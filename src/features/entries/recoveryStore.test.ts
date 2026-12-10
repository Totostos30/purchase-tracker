import { afterEach, describe, expect, it, vi } from 'vitest'
import { RECOVERY_WINDOW_MS, recovery, useRecoveryStore } from '@/features/entries/recoveryStore'

afterEach(() => {
  vi.useRealTimers()
  recovery.clear()
})

describe('вернуться к черновику', () => {
  it('окно живёт 10 секунд, затем черновик выбрасывается', () => {
    vi.useFakeTimers()
    const restore = vi.fn()
    const dismiss = vi.fn()

    recovery.arm('purchase', restore, dismiss)
    expect(useRecoveryStore.getState().kind).toBe('purchase')

    vi.advanceTimersByTime(RECOVERY_WINDOW_MS - 100)
    expect(useRecoveryStore.getState().kind).toBe('purchase')

    vi.advanceTimersByTime(100)
    expect(useRecoveryStore.getState().kind).toBeNull()
    expect(dismiss).toHaveBeenCalledTimes(1)
    expect(restore).not.toHaveBeenCalled()
  })

  it('стрелка возвращает, крестик выбрасывает', () => {
    const restore = vi.fn()
    const dismiss = vi.fn()

    recovery.arm('receipt', restore, dismiss)
    recovery.restoreNow()
    expect(restore).toHaveBeenCalledTimes(1)
    expect(useRecoveryStore.getState().kind).toBeNull()

    recovery.arm('receipt', restore, dismiss)
    recovery.dismissNow()
    expect(dismiss).toHaveBeenCalledTimes(1)
    expect(useRecoveryStore.getState().kind).toBeNull()
  })

  it('новое черновик заменяет старое окно', () => {
    vi.useFakeTimers()
    const first = vi.fn()
    const second = vi.fn()

    recovery.arm('purchase', first, first)
    vi.advanceTimersByTime(5000)
    recovery.arm('receipt', second, second)
    vi.advanceTimersByTime(6000)

    // Старое окно не должно выстрелить: отсчёт начался заново
    expect(useRecoveryStore.getState().kind).toBe('receipt')
    vi.advanceTimersByTime(4000)
    expect(useRecoveryStore.getState().kind).toBeNull()
  })
})
