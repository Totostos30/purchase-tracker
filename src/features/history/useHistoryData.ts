import { useCallback, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { addMonths, endOfMonth, startOfMonth, todayISO } from '@/lib/date'
import { buildMonthSections, type MonthSection } from '@/features/history/months'
import type { Category, Entry } from '@/db/types'

export type { MonthSection }

const MAX_MONTHS = 24

/**
 * Лента истории окнами по месяцам: сначала текущий, затем «показать раньше».
 * Так мы не рендерим тысячи строк сразу и не тащим виртуализацию.
 */
export interface HistoryFilters {
  /** Показать только покупки этой группы */
  groupId?: string | null
}

export function useHistoryData(filters: HistoryFilters = {}) {
  const [monthsBack, setMonthsBack] = useState(1)
  const groupId = filters.groupId ?? null
  const today = todayISO()

  const range = useMemo(() => {
    const start = startOfMonth(addMonths(today, -(monthsBack - 1)))
    const end = endOfMonth(today)
    return { start, end }
  }, [monthsBack, today])

  const entries = useLiveQuery(
    () => db.entries.where('date').between(range.start, range.end, true, true).toArray(),
    [range.start, range.end],
  )

  const categories = useLiveQuery(() => db.categories.toArray(), [], [] as Category[])

  const filtered = useMemo<Entry[] | undefined>(() => {
    if (!entries) return undefined
    if (!groupId) return entries
    return entries.filter((entry) => entry.groupId === groupId)
  }, [entries, groupId])

  const months = useMemo<MonthSection[]>(() => (filtered ? buildMonthSections(filtered) : []), [filtered])

  // Стабильная ссылка: иначе IntersectionObserver пересоздаётся на каждый рендер
  const loadMore = useCallback(() => setMonthsBack((n) => Math.min(n + 1, MAX_MONTHS)), [])

  return {
    months,
    categories: categories ?? [],
    loading: entries === undefined,
    canLoadMore: monthsBack < MAX_MONTHS,
    loadMore,
    range,
  }
}
