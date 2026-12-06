import { create } from 'zustand'
import type { Entry } from '@/db/types'

interface SelectionState {
  active: boolean
  /** выбранные записи целиком: нужны и id, и суммы для панели действий */
  items: Entry[]
  start: (entry: Entry) => void
  toggle: (entry: Entry) => void
  clear: () => void
  has: (id: string) => boolean
  totalCents: () => number
}

/**
 * Режим выбора покупок. Живёт выше ленты, чтобы панель действий и шит создания
 * группы не зависели от того, какая страница открыта.
 */
export const useSelectionStore = create<SelectionState>((set, get) => ({
  active: false,
  items: [],
  start: (entry) => set({ active: true, items: [entry] }),
  toggle: (entry) => {
    const { items } = get()
    const exists = items.some((e) => e.id === entry.id)
    const next = exists ? items.filter((e) => e.id !== entry.id) : [...items, entry]
    set({ items: next, active: next.length > 0 })
  },
  clear: () => set({ active: false, items: [] }),
  has: (id) => get().items.some((e) => e.id === id),
  totalCents: () => get().items.reduce((sum, e) => sum + e.amountCents, 0),
}))

export const selection = {
  start: (entry: Entry) => useSelectionStore.getState().start(entry),
  toggle: (entry: Entry) => useSelectionStore.getState().toggle(entry),
  clear: () => useSelectionStore.getState().clear(),
}

/** Держит «Сумма»-селектор стабильным: считаем в компоненте по items */
export function useSelectedItems() {
  return useSelectionStore((s) => s.items)
}
