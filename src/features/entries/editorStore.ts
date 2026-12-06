import { create } from 'zustand'
import type { Entry } from '@/db/types'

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
  openEdit: (entry) => set({ open: true, entry }),
  close: () => set({ open: false, entry: null }),
}))

export const editor = {
  openCreate: () => useEditorStore.getState().openCreate(),
  openEdit: (entry: Entry) => useEditorStore.getState().openEdit(entry),
  close: () => useEditorStore.getState().close(),
}
