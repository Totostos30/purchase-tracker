import type { Category, Entry } from '@/db/types'
import { dayMonth, monthKey } from '@/lib/date'

/**
 * Чистые вычисления экрана группы: состав по категориям и подпись периода.
 * Вынесены из `GroupPage.tsx`, чтобы их можно было проверить юнит-тестом.
 */

export interface GroupBreakdownRow {
  key: string
  /** сумма по категории, копейки */
  sum: number
  category: Category | undefined
}

/** Суммы по категориям, от крупной к мелкой; записи без категории не теряются */
export function groupBreakdown(
  entries: readonly Entry[],
  categories: readonly Category[],
): GroupBreakdownRow[] {
  const byId = new Map(categories.map((category) => [category.id, category]))
  const sums = new Map<string, number>()

  for (const entry of entries) {
    const key = entry.categoryId ?? 'unknown'
    sums.set(key, (sums.get(key) ?? 0) + entry.amountCents)
  }

  return [...sums.entries()]
    .map(([key, sum]) => ({ key, sum, category: byId.get(key) }))
    .sort((a, b) => b.sum - a.sum)
}

/** «4 декабря», «4 декабря – 6 декабря», «28 декабря – 3 января» */
export function groupPeriod(dates: readonly string[]): string {
  if (dates.length === 0) return ''
  const sorted = [...new Set(dates)].sort()
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (!first || !last) return ''
  if (first === last) return dayMonth(first)
  if (monthKey(first) === monthKey(last)) {
    return `${dayMonth(first)} – ${last.slice(8, 10)}`
  }
  return `${dayMonth(first)} – ${dayMonth(last)}`
}
