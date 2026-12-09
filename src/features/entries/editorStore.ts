import { create } from 'zustand'
import type { Entry } from '@/db/types'
import type { EditorDraft } from '@/features/entries/editorDraft'
import { toast } from '@/ui/toastStore'

interface EditorState {
  open: boolean
  /** null — создание новой покупки */
  entry: Entry | null
  /** Заполнение формы по умолчанию: приходит из QR-кода чека */
  draft: EditorDraft | null
  openCreate: (draft?: EditorDraft | null) => void
  openEdit: (entry: Entry) => void
  close: () => void
}

/**
 * Состояние формы покупки вынесено в стор: открыть её можно откуда угодно —
 * из ленты, из группы, из статистики — без протаскивания колбэков через всё дерево.
 */
export const useEditorStore = create<EditorState>((set) => ({
  open: false,
  entry: null,
  draft: null,
  openCreate: (draft = null) => set({ open: true, entry: null, draft }),
  openEdit: (entry) => {
    // Форма покупки умеет работать только с расходами: у дохода/копилки/долга
    // свои поля, и правка «как покупки» сломала бы отчёты
    if (entry.kind !== 'expense') {
      toast.show('Это операция, а не покупка — изменить её пока нельзя')
      return
    }
    set({ open: true, entry, draft: null })
  },
  close: () => set({ open: false, entry: null, draft: null }),
}))

export const editor = {
  openCreate: (draft?: EditorDraft | null) => useEditorStore.getState().openCreate(draft),
  openEdit: (entry: Entry) => useEditorStore.getState().openEdit(entry),
  close: () => useEditorStore.getState().close(),
}
