import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import type { Category, Entry, Group, ReceiptItem } from '@/db/types'
import { todayISO } from '@/lib/date'
import { statsRange, type CustomRange, type RangeId } from '@/features/stats/aggregate'

export interface StatsData {
  entries: Entry[] | undefined
  receiptItems: ReceiptItem[] | undefined
  categories: Category[] | undefined
  groups: Group[] | undefined
  loading: boolean
}

/**
 * Данные периода и такого же периода шагом назад — одним запросом по индексу `date`:
 * границы соседние, поэтому `between(prevStart, end)` отдаёт ровно два периода.
 *
 * Позиции чеков запрашиваем только когда они реально нужны: если среди покупок
 * периода нет ни одной записи с чеком, второй запрос не выполняется.
 */
export function useStatsData(period: RangeId, customRange?: CustomRange): StatsData {
  const today = todayISO()
  const range = useMemo(
    () => statsRange(period, today, customRange),
    [period, today, customRange?.start, customRange?.end],
  )

  const live = useLiveQuery(async () => {
    const entries = await db.entries
      .where('date')
      .between(range.prevStart, range.end, true, true)
      .toArray()

    const withReceipt = entries.filter(
      (e) =>
        e.date >= range.start &&
        e.kind === 'expense' &&
        (Boolean(e.receiptId) || e.source === 'receipt' || e.source === 'qr'),
    )

    const receiptItems =
      withReceipt.length > 0
        ? await db.receiptItems
            .where('entryId')
            .anyOf(withReceipt.map((e) => e.id))
            .toArray()
        : []

    return { entries, receiptItems, rangeKey: `${range.prevStart}..${range.end}` }
  }, [range.start, range.end, range.prevStart, range.prevEnd])

  const categories = useLiveQuery(() => db.categories.toArray(), [])
  const groups = useLiveQuery(() => db.groups.toArray(), [])

  // useLiveQuery отдаёт прошлый результат, пока новый запрос не завершился:
  // сравниваем «к какому периоду относятся данные» и не показываем чужие цифры
  const ready = Boolean(live && live.rangeKey === `${range.prevStart}..${range.end}`)

  return {
    entries: ready ? live?.entries : undefined,
    receiptItems: ready ? live?.receiptItems : undefined,
    categories,
    groups,
    loading: !ready || categories === undefined || groups === undefined,
  }
}
