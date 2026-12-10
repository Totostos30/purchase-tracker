import { create } from 'zustand'
import type { Entry } from '@/db/types'
import { toast } from '@/ui/toastStore'

interface EditorState {
  open: boolean
  /** null — создание новой покупки */
  entry: Entry | null
  openCreate: () => void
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
  openCreate: () => set({ open: true, entry: null }),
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
    set({ open: true, entry })
  },
  close: () => set({ open: false, entry: null }),
}))

export const editor = {
  openCreate: () => useEditorStore.getState().openCreate(),
  openEdit: (entry: Entry) => useEditorStore.getState().openEdit(entry),
  close: () => useEditorStore.getState().close(),
}
