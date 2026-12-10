import { create } from 'zustand'
import type { Entry } from '@/db/types'
import { toast } from '@/ui/toastStore'

/** Снимок незаполненной формы: что вернуть, если её закрыли случайно */
export interface EntryDraftSnapshot {
  amount: string
  categoryId: string
  date: string
  title: string
}

interface EditorState {
  open: boolean
  /** null — создание новой покупки */
  entry: Entry | null
  /** черновик, который надо подставить при следующем открытии */
  pendingDraft: EntryDraftSnapshot | null
  /** таббар попросил закрыть форму: EntryEditor сохранит черновик и закроет */
  closeRequest: boolean
  openCreate: (draft?: EntryDraftSnapshot) => void
  openEdit: (entry: Entry) => void
  close: () => void
  /** закрыть «как пользователь»: с сохранением черновика на 10 секунд */
  requestClose: () => void
  clearCloseRequest: () => void
  /** забрать черновик и очистить, чтобы он не применился дважды */
  takeDraft: () => EntryDraftSnapshot | null
}

/**
 * Состояние формы покупки вынесено в стор: открыть её можно откуда угодно —
 * из ленты, из группы, из статистики — без протаскивания колбэков через всё дерево.
 */
export const useEditorStore = create<EditorState>((set, get) => ({
  open: false,
  entry: null,
  pendingDraft: null,
  closeRequest: false,
  openCreate: (draft) => set({ open: true, entry: null, pendingDraft: draft ?? null }),
  openEdit: (entry) => {
    // Форма покупки умеет работать только с расходами: у дохода/копилки/долга
    // свои поля, и правка «как покупки» сломала бы отчёты
    if (entry.kind !== 'expense') {
      toast.show(
        entry.kind === 'income'
          ? 'Доход меняется в «Деньгах» → «Доходы»'
          : 'Это операция, а не покупка — изменить её пока нельзя',
      )
      return
    }
    set({ open: true, entry, pendingDraft: null })
  },
  close: () => set({ open: false, entry: null, pendingDraft: null, closeRequest: false }),
  requestClose: () => set({ closeRequest: true }),
  clearCloseRequest: () => set({ closeRequest: false }),
  takeDraft: () => {
    const draft = get().pendingDraft
    if (draft) set({ pendingDraft: null })
    return draft
  },
}))

export const editor = {
  openCreate: (draft?: EntryDraftSnapshot) => useEditorStore.getState().openCreate(draft),
  openEdit: (entry: Entry) => useEditorStore.getState().openEdit(entry),
  close: () => useEditorStore.getState().close(),
  requestClose: () => useEditorStore.getState().requestClose(),
  clearCloseRequest: () => useEditorStore.getState().clearCloseRequest(),
  takeDraft: () => useEditorStore.getState().takeDraft(),
}
