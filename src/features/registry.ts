import type { IconName } from '@/ui/Icon'

/**
 * Реестр функций. Одна функция = одна запись здесь + папка src/features/<id>.
 * `enabled: false` — функция спрятана (нет в навигации), код остаётся в проекте.
 * Удаление функции описано в docs/FEATURES.md.
 */

export type FeatureId =
  | 'history'
  | 'entries'
  | 'groups'
  | 'categories'
  | 'money'
  | 'savings'
  | 'loans'
  | 'stats'
  | 'receipts'
  | 'settings'

export interface FeatureMeta {
  id: FeatureId
  title: string
  /** Маршрут (hash), если у функции есть экран */
  route?: string
  /** Пункт в нижней навигации */
  nav?: { slot: 'left' | 'right'; icon: IconName; label: string }
  enabled: boolean
}

export const FEATURES: readonly FeatureMeta[] = [
  { id: 'history', title: 'История', route: '/', nav: { slot: 'left', icon: 'history', label: 'История' }, enabled: true },
  { id: 'money', title: 'Деньги', route: '/money', nav: { slot: 'left', icon: 'money', label: 'Деньги' }, enabled: true },
  { id: 'stats', title: 'Статистика', route: '/stats', nav: { slot: 'right', icon: 'stats', label: 'Статистика' }, enabled: true },
  { id: 'settings', title: 'Настройки', route: '/settings', nav: { slot: 'right', icon: 'settings', label: 'Ещё' }, enabled: true },

  { id: 'entries', title: 'Добавление покупки', enabled: true },
  { id: 'categories', title: 'Категории', route: '/categories', enabled: true },
  { id: 'groups', title: 'Группы покупок', route: '/groups', enabled: true },
  { id: 'savings', title: 'Накопления', enabled: true },
  { id: 'loans', title: 'Долги', enabled: true },
  { id: 'receipts', title: 'Распознавание чеков', enabled: true },
]

export function featureById(id: FeatureId): FeatureMeta {
  const found = FEATURES.find((f) => f.id === id)
  if (!found) throw new Error(`Неизвестная функция: ${id}`)
  return found
}

export function isEnabled(id: FeatureId): boolean {
  return featureById(id).enabled
}

export const navItems = FEATURES.filter((f) => f.nav && f.enabled && f.route)
