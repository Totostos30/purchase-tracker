import { create } from 'zustand'

/**
 * Выключение разделов без пересборки проекта: пользователь может спрятать
 * «Статистику» или «Деньги», если они ему не нужны. Значение живёт в localStorage.
 */
const STORAGE_KEY = 'pt.disabledSections'

function readDisabled(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

interface FeatureState {
  disabled: string[]
  toggle: (id: string) => void
  enable: (id: string) => void
}

export const useFeatureStore = create<FeatureState>((set, get) => ({
  disabled: readDisabled(),
  toggle: (id) => {
    const disabled = get().disabled
    const next = disabled.includes(id) ? disabled.filter((x) => x !== id) : [...disabled, id]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    set({ disabled: next })
  },
  enable: (id) => {
    const next = get().disabled.filter((x) => x !== id)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    set({ disabled: next })
  },
}))

export function isSectionEnabled(id: string): boolean {
  return !useFeatureStore.getState().disabled.includes(id)
}
