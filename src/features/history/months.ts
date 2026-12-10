import { groupByDay, type DayBucket } from '@/lib/ledger'
import { monthLabel } from '@/lib/date'
import type { Entry } from '@/db/types'

/**
 * Разбивка ленты на месяцы и дни. Отдельно от хука `useHistoryData`, чтобы
 * порядок и суммы можно было проверить юнит-тестом, а не только глазами.
 */

export interface MonthSection {
  key: string
  label: string
  days: DayBucket[]
  spentCents: number
  incomeCents: number
}

/** Новые месяцы сверху, внутри месяца — дни от новых к старым */
export function buildMonthSections(entries: readonly Entry[]): MonthSection[] {
  const byMonth = new Map<string, Entry[]>()
  for (const entry of entries) {
    const key = entry.date.slice(0, 7)
    const list = byMonth.get(key)
    if (list) list.push(entry)
    else byMonth.set(key, [entry])
  }

  return [...byMonth.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([key, list]) => {
      let spent = 0
      let income = 0
      for (const entry of list) {
        if (entry.kind === 'expense') spent += entry.amountCents
        else if (entry.kind === 'income') income += entry.amountCents
      }
      return {
        key,
        label: monthLabel(`${key}-01`),
        days: groupByDay(list),
        spentCents: spent,
        incomeCents: income,
      }
    })
}
