import { create } from 'zustand'
import { newId } from '@/lib/ids'

export interface ToastAction {
  label: string
  onClick: () => void
}

interface ToastItem {
  id: string
  message: string
  action?: ToastAction
}

interface ToastState {
  item: ToastItem | null
  show: (message: string, action?: ToastAction) => void
  hide: () => void
}

let timer: ReturnType<typeof setTimeout> | undefined

/** Один тост за раз — этого достаточно и не засоряет экран */
export const useToastStore = create<ToastState>((set) => ({
  item: null,
  show: (message, action) => {
    const item: ToastItem = { id: newId(), message }
    if (action) item.action = action
    set({ item })
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => set({ item: null }), action ? 5200 : 2600)
  },
  hide: () => {
    if (timer) clearTimeout(timer)
    set({ item: null })
  },
}))

export const toast = {
  show: (message: string, action?: ToastAction) => useToastStore.getState().show(message, action),
  hide: () => useToastStore.getState().hide(),
}
