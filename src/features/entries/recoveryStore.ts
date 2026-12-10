import { create } from 'zustand'

/**
 * «Вернуться к черновику»: если форму покупки или проверку чека закрыли
 * случайно, 10 секунд на таббаре горит стрелка назад и серая кнопка сброса.
 * По истечении окна черновик выбрасывается, плюс возвращается на место.
 */

export type RecoveryKind = 'purchase' | 'receipt'

export const RECOVERY_WINDOW_MS = 10_000

interface RecoveryState {
  kind: RecoveryKind | null
  /** открыть закрытую форму/проверку обратно */
  restore: () => void
  /** окончательно выбросить черновик (кнопка с крестиком или истечение времени) */
  dismiss: () => void
  arm: (kind: RecoveryKind, restore: () => void, dismiss: () => void) => void
  restoreNow: () => void
  dismissNow: () => void
  clear: () => void
}

let timer: ReturnType<typeof setTimeout> | undefined

const NOOP = () => {}

export const useRecoveryStore = create<RecoveryState>((set, get) => {
  const stop = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
  }

  return {
    kind: null,
    restore: NOOP,
    dismiss: NOOP,

    arm: (kind, restore, dismiss) => {
      stop()
      set({ kind, restore, dismiss })
      timer = setTimeout(() => {
        timer = undefined
        // Время вышло: освобождаем черновик, чтобы не держать фото в памяти
        const drop = get().dismiss
        set({ kind: null, restore: NOOP, dismiss: NOOP })
        drop()
      }, RECOVERY_WINDOW_MS)
    },

    restoreNow: () => {
      if (!get().kind) return
      const restore = get().restore
      stop()
      set({ kind: null, restore: NOOP, dismiss: NOOP })
      restore()
    },

    dismissNow: () => {
      if (!get().kind) return
      const dismiss = get().dismiss
      stop()
      set({ kind: null, restore: NOOP, dismiss: NOOP })
      dismiss()
    },

    clear: () => {
      stop()
      set({ kind: null, restore: NOOP, dismiss: NOOP })
    },
  }
})

export const recovery = {
  arm: (kind: RecoveryKind, restore: () => void, dismiss: () => void) =>
    useRecoveryStore.getState().arm(kind, restore, dismiss),
  restoreNow: () => useRecoveryStore.getState().restoreNow(),
  dismissNow: () => useRecoveryStore.getState().dismissNow(),
  clear: () => useRecoveryStore.getState().clear(),
}
