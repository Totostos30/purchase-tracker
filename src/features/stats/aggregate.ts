/**
 * Чистая арифметика экрана «Статистика». Никаких обращений к БД и React:
 * на вход — записи, категории и позиции чеков, на выход — готовые к отрисовке блоки.
 * Денежную арифметику не дублируем: суммы и разбивка берутся из `lib/ledger`.
 */

import type { Category, Entry, Group, ReceiptItem } from '@/db/types'
import {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  fromISODate,
  startOfMonth,
  todayISO,
  weekdayName,
  type ISODate,
} from '@/lib/date'
import { byCategory, totals, type CategorySlice } from '@/lib/ledger'
import { formatMoney } from '@/lib/money'

/** Меньше трёх покупок за период — показываем не графики, а приглашение добавить записи. */
export const MIN_PURCHASES = 3

export type PeriodId = 'week' | 'month' | 'year'

/** Период статистики: готовые отрезки или свой диапазон дат */
export type RangeId = PeriodId | 'custom'

export interface CustomRange {
  start: ISODate
  end: ISODate
}

/** Свой диапазон ограничен: длинный ряд столбиков на телефоне нечитаем */
export const CUSTOM_MAX_DAYS = 92

export interface PeriodOption {
  id: PeriodId
  label: string
}

export const PERIOD_OPTIONS: readonly PeriodOption[] = [
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Месяц' },
  { id: 'year', label: 'Год' },
]

const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
] as const

const MONTHS_NOMINATIVE = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
] as const

const MONTHS_SHORT = [
  'янв', 'февр', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сент', 'окт', 'нояб', 'дек',
] as const

function monthIndex(iso: ISODate): number {
  return Number(iso.slice(5, 7)) - 1
}

function monthName(iso: ISODate, form: 'gen' | 'nom' | 'short'): string {
  const i = monthIndex(iso)
  const list = form === 'gen' ? MONTHS_GENITIVE : form === 'nom' ? MONTHS_NOMINATIVE : MONTHS_SHORT
  return list[i] ?? ''
}

function dayOfMonth(iso: ISODate): number {
  return Number(iso.slice(8, 10))
}

/** «4 дек» — компактная дата для графиков и списков */
export function shortDate(iso: ISODate): string {
  return `${dayOfMonth(iso)} ${monthName(iso, 'short')}`
}

/** «4 декабря» — дата в карточке покупки */
export function longDate(iso: ISODate): string {
  return `${dayOfMonth(iso)} ${monthName(iso, 'gen')}`
}

/** Русское склонение: 1 день / 2 дня / 5 дней */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n)
  const tail = abs % 100
  if (tail >= 11 && tail <= 14) return many
  switch (abs % 10) {
    case 1:
      return one
    case 2:
    case 3:
    case 4:
      return few
    default:
      return many
  }
}

export interface PeriodRange {
  start: ISODate
  end: ISODate
  prevStart: ISODate
  prevEnd: ISODate
}

/**
 * Границы периода и такого же периода, сдвинутого назад на один шаг.
 * Неделя — с понедельника по воскресенье, месяц — календарный, год — с 1 января.
 */
export function periodRange(period: PeriodId, today: ISODate = todayISO()): PeriodRange {
  if (period === 'week') {
    // getDay(): 0 — воскресенье; приводим к 0 — понедельник
    const offset = (fromISODate(today).getDay() + 6) % 7
    const start = addDays(today, -offset)
    return {
      start,
      end: addDays(start, 6),
      prevStart: addDays(start, -7),
      prevEnd: addDays(start, -1),
    }
  }

  if (period === 'month') {
    const prevMonth = addMonths(today, -1)
    return {
      start: startOfMonth(today),
      end: endOfMonth(today),
      prevStart: startOfMonth(prevMonth),
      prevEnd: endOfMonth(prevMonth),
    }
  }

  const year = Number(today.slice(0, 4))
  return {
    start: `${year}-01-01`,
    end: `${year}-12-31`,
    prevStart: `${year - 1}-01-01`,
    prevEnd: `${year - 1}-12-31`,
  }
}

/**
 * Свой диапазон: прошлый отрезок — такой же длины сразу перед началом.
 * Используется для сравнения «как было раньше».
 */
export function customPeriodRange(custom: CustomRange): PeriodRange {
  const days = Math.max(1, daysBetween(custom.start, custom.end) + 1)
  const prevEnd = addDays(custom.start, -1)
  return {
    start: custom.start,
    end: custom.end,
    prevStart: addDays(prevEnd, -(days - 1)),
    prevEnd,
  }
}

/** Границы для любого режима: готовый период или свой диапазон */
export function statsRange(range: RangeId, today: ISODate, customRange?: CustomRange): PeriodRange {
  if (range === 'custom' && customRange) return customPeriodRange(customRange)
  return periodRange(range === 'custom' ? 'month' : range, today)
}

/** «1–30 ноября» под переключателем периода */
export function periodLabel(period: RangeId, range: PeriodRange): string {
  if (period === 'year') return `${range.start.slice(0, 4)} год`

  const from = dayOfMonth(range.start)
  const to = dayOfMonth(range.end)
  const fromMonth = monthName(range.start, 'gen')
  const toMonth = monthName(range.end, 'gen')

  if (period === 'custom') {
    const year = range.end.slice(0, 4)
    if (range.start.slice(0, 7) === range.end.slice(0, 7)) return `${from}–${to} ${fromMonth} ${year}`
    return `${from} ${fromMonth} – ${to} ${toMonth} ${year}`
  }

  if (range.start.slice(0, 7) === range.end.slice(0, 7)) return `${from}–${to} ${fromMonth}`
  return `${from} ${fromMonth} – ${to} ${toMonth}`
}

/** «в прошлом месяце» / «на прошлой неделе» / «в прошлом году» */
export function comparisonPhrase(period: RangeId): string {
  if (period === 'week') return 'на прошлой неделе'
  if (period === 'month') return 'в прошлом месяце'
  if (period === 'custom') return 'в предыдущем диапазоне'
  return 'в прошлом году'
}

export interface Delta {
  curCents: number
  prevCents: number
  diffCents: number
  /** null — в прошлом периоде трат/доходов не было, сравнивать не с чем */
  pct: number | null
}

export function makeDelta(curCents: number, prevCents: number): Delta {
  const diffCents = curCents - prevCents
  return { curCents, prevCents, diffCents, pct: prevCents > 0 ? diffCents / prevCents : null }
}

/** «на 23% больше» — направление словом, без стрелок */
export function deltaPhrase(delta: Delta): string | null {
  if (delta.pct === null) return null
  const pct = Math.round(Math.abs(delta.pct) * 100)
  if (pct === 0) return delta.diffCents === 0 ? 'столько же' : 'почти столько же'
  return `на ${pct}% ${delta.diffCents > 0 ? 'больше' : 'меньше'}`
}

/** Один столбик графика: день недели/месяца или месяц года */
export interface Bucket {
  key: string
  /** «4 дек» / «декабрь» — для всплывающей подписи */
  label: string
  /** только подписи по краям: «пн», «1», «янв» */
  edge: string
  spentCents: number
  count: number
}

/**
 * Расходы по дням (неделя/месяц) или по месяцам (год).
 * Дни без покупок остаются в наборе нулями: важна форма ряда, а не только данные.
 */
export function spendBuckets(
  period: RangeId,
  range: PeriodRange,
  entries: readonly Entry[],
): Bucket[] {
  const sums = new Map<ISODate, { spentCents: number; count: number }>()
  for (const e of entries) {
    if (e.kind !== 'expense') continue
    if (e.date < range.start || e.date > range.end) continue
    const row = sums.get(e.date) ?? { spentCents: 0, count: 0 }
    row.spentCents += e.amountCents
    row.count += 1
    sums.set(e.date, row)
  }

  if (period === 'year') {
    const year = range.start.slice(0, 4)
    const buckets: Bucket[] = MONTHS_NOMINATIVE.map((name, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`
      let spentCents = 0
      let count = 0
      for (const [date, row] of sums) {
        if (date.slice(0, 7) !== key) continue
        spentCents += row.spentCents
        count += row.count
      }
      return {
        key,
        label: name,
        edge: MONTHS_SHORT[i] ?? '',
        spentCents,
        count,
      }
    })
    return buckets
  }

  const buckets: Bucket[] = []
  for (let date = range.start; date <= range.end; date = addDays(date, 1)) {
    const row = sums.get(date)
    buckets.push({
      key: date,
      label: shortDate(date),
      edge: period === 'week' ? weekdayName(date, true) : String(dayOfMonth(date)),
      spentCents: row?.spentCents ?? 0,
      count: row?.count ?? 0,
    })
  }
  return buckets
}

export interface CountRow {
  name: string
  /** число покупок или суммарное количество товара */
  count: number
}

/** Топ продуктов по количеству — только если по записям периода есть позиции чеков */
export function topProducts(
  items: readonly ReceiptItem[],
  periodEntries: readonly Entry[],
): CountRow[] | null {
  if (items.length === 0) return null

  const allowed = new Set<string>()
  for (const e of periodEntries) {
    if (e.kind === 'expense') allowed.add(e.id)
  }

  const byName = new Map<string, CountRow>()
  for (const item of items) {
    if (!allowed.has(item.entryId)) continue
    const name = item.name.trim().replace(/\s+/g, ' ')
    if (!name) continue
    const key = name.toLocaleLowerCase('ru-RU')
    const row = byName.get(key) ?? { name, count: 0 }
    row.count += item.qty > 0 ? item.qty : 1
    byName.set(key, row)
  }

  const rows = [...byName.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'),
  )
  return rows.length > 0 ? rows.slice(0, 5) : null
}

/** Самая дорогая покупка периода */
export function priciestEntry(entries: readonly Entry[]): Entry | null {
  let best: Entry | null = null
  for (const e of entries) {
    if (e.kind !== 'expense') continue
    if (!best || e.amountCents > best.amountCents) best = e
  }
  return best
}

/**
 * Доли в целых процентах, которые в сумме дают ровно 100
 * (метод наибольших остатков — иначе донат и легенда «не сходятся»).
 */
/**
 * Разбивка расходов: покупки внутри группы показываем ОДНОЙ позицией
 * (название, иконка и цвет группы), остальное — по категориям.
 * Так в кольце и списке видно «Готовка еды — 60 000 ₽», а не куски по категориям.
 */
function groupAwareSlices(
  entries: readonly Entry[],
  categories: readonly Category[],
  groupsById: Map<string, Group>,
): CategorySlice[] {
  const categoriesSlices = byCategory(
    entries.filter((entry) => !entry.groupId),
    categories,
    'expense',
  )

  const groupTotals = new Map<string, { total: number; count: number }>()
  for (const entry of entries) {
    if (!entry.groupId) continue
    const row = groupTotals.get(entry.groupId) ?? { total: 0, count: 0 }
    row.total += entry.amountCents
    row.count += 1
    groupTotals.set(entry.groupId, row)
  }

  const grand =
    categoriesSlices.reduce((sum, slice) => sum + slice.totalCents, 0) +
    [...groupTotals.values()].reduce((sum, row) => sum + row.total, 0)

  const groupSlices: CategorySlice[] = [...groupTotals.entries()].map(([groupId, row]) => {
    const group = groupsById.get(groupId)
    return {
      categoryId: `group-${groupId}`,
      name: group?.title ?? 'Группа покупок',
      icon: group?.icon ?? 'receipt',
      color: group?.color ?? '#8a8f88',
      totalCents: row.total,
      count: row.count,
      share: grand > 0 ? row.total / grand : 0,
    }
  })

  return [...categoriesSlices, ...groupSlices]
    .map((slice) => ({ ...slice, share: grand > 0 ? slice.totalCents / grand : 0 }))
    .sort((a, b) => b.totalCents - a.totalCents)
}

export function percentShares(values: readonly number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0)
  if (total <= 0) return values.map(() => 0)

  const raw = values.map((v) => (v / total) * 100)
  const result = raw.map((v) => Math.floor(v))
  let rest = 100 - result.reduce((sum, v) => sum + v, 0)

  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)

  for (const { i } of order) {
    if (rest <= 0) break
    result[i] = (result[i] ?? 0) + 1
    rest -= 1
  }
  return result
}

export interface Insight {
  key: string
  text: string
}

export interface InsightInput {
  period: RangeId
  slices: readonly CategorySlice[]
  /** суммы прошлого периода по id категорий */
  prevCategoryTotals: ReadonlyMap<string, number>
  expenseCents: number
  dailyAvgCents: number
  daysElapsed: number
  daysWithoutSpending: number
}

/** 2–4 утверждения, целиком выведенные из цифр периода */
export function buildInsights(input: InsightInput): Insight[] {
  const out: Insight[] = []
  const phrase = comparisonPhrase(input.period)

  let change: { name: string; pct: number; diff: number } | null = null
  for (const slice of input.slices) {
    const prev = input.prevCategoryTotals.get(slice.categoryId) ?? 0
    if (prev <= 0) continue
    const diff = slice.totalCents - prev
    const pct = diff / prev
    if (Math.abs(pct) < 0.15) continue
    if (!change || Math.abs(diff) > Math.abs(change.diff)) {
      change = { name: slice.name, pct, diff }
    }
  }

  if (change) {
    const pct = Math.round(Math.abs(change.pct) * 100)
    const word = change.diff > 0 ? 'больше' : 'меньше'
    // Название категории вставляем как есть: падеж у пользовательских названий
    // непредсказуем («Одежда», «Кафе», «Продукты»), поэтому без «на … ушло».
    out.push({ key: 'change', text: `${change.name}: на ${pct}% ${word}, чем ${phrase}` })
  }

  const top = input.slices[0]
  if (top && input.slices.length > 1 && top.share >= 0.25) {
    out.push({ key: 'share', text: `${top.name}: ${Math.round(top.share * 100)}% расходов` })
  }

  if (input.expenseCents > 0 && input.daysElapsed >= 2) {
    out.push({
      key: 'daily',
      text: `Тратил в среднем ${formatMoney(input.dailyAvgCents)} в день`,
    })
  }

  if (input.expenseCents > 0 && input.daysWithoutSpending >= 2 && input.daysElapsed >= 5) {
    const days = plural(input.daysWithoutSpending, 'день', 'дня', 'дней')
    out.push({ key: 'quiet', text: `${input.daysWithoutSpending} ${days} без трат` })
  }

  return out.slice(0, 4)
}

/** Сколько дней периода уже прошло и сколько из них прошли без покупок */
function countDays(
  range: PeriodRange,
  today: ISODate,
  spentDates: ReadonlySet<ISODate>,
): { elapsed: number; quiet: number } {
  const end = range.end < today ? range.end : today
  if (end < range.start) return { elapsed: 0, quiet: 0 }

  let elapsed = 0
  let quiet = 0
  for (let date = range.start; date <= end; date = addDays(date, 1)) {
    elapsed += 1
    if (!spentDates.has(date)) quiet += 1
  }
  return { elapsed, quiet }
}

export interface StatsInput {
  period: RangeId
  /** свой диапазон: используется, когда period === 'custom' */
  customRange?: CustomRange
  today: ISODate
  entries: readonly Entry[]
  categories: readonly Category[]
  receiptItems: readonly ReceiptItem[]
  /** группы покупок: в статистике группа считается одной тратой */
  groups?: readonly Group[]
}

export interface Stats {
  range: PeriodRange
  periodLabel: string
  comparisonPhrase: string
  hasData: boolean
  purchaseCount: number
  expenseCents: number
  incomeCents: number
  saldoCents: number
  avgCheckCents: number
  expenseDelta: Delta
  incomeDelta: Delta
  /** разбивка расходов по категориям, по убыванию суммы */
  slices: CategorySlice[]
  /** целые проценты, сумма = 100 */
  slicePercents: number[]
  /** покупки периода, новые сверху — для раскрытия категории в легенде */
  expenses: Entry[]
  /** настоящие покупки групп по id — раскрытие группы по датам */
  groupEntries: Record<string, Entry[]>
  bucketUnit: 'day' | 'month'
  buckets: Bucket[]
  peak: Bucket | null
  topProducts: CountRow[] | null
  priciest: Entry | null
  daysElapsed: number
  daysWithoutSpending: number
  dailyAvgCents: number
  insights: Insight[]
}

/**
 * Самая дорогая трата: группа покупок считается как одна трата,
 * иначе «победителем» всегда оказывался один дорогой продукт из группы.
 */
function pickPriciest(
  entries: readonly Entry[],
  groupedTotals: Map<string, number>,
  groupsById: Map<string, Group>,
): Entry | null {
  const single = priciestEntry(entries.filter((entry) => !entry.groupId))
  let best: Entry | null = single
  let bestCents = single?.amountCents ?? 0

  for (const [groupId, total] of groupedTotals) {
    if (total <= bestCents) continue
    const newest = entries.find((entry) => entry.groupId === groupId)
    if (!newest) continue
    best = {
      ...newest,
      id: `group-${groupId}`,
      title: groupsById.get(groupId)?.title ?? 'Группа покупок',
      amountCents: total,
    }
    bestCents = total
  }

  return best
}
export function buildStats(input: StatsInput): Stats {
  const { period, today, categories, receiptItems, customRange } = input
  const range = statsRange(period, today, customRange)

  const current: Entry[] = []
  const previous: Entry[] = []
  for (const entry of input.entries) {
    if (entry.date >= range.start && entry.date <= range.end) current.push(entry)
    else if (entry.date >= range.prevStart && entry.date <= range.prevEnd) previous.push(entry)
  }

  const curTotals = totals(current)
  const prevTotals = totals(previous)

  const expenses = current
    .filter((e) => e.kind === 'expense')
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
  const prevExpenses = previous.filter((e) => e.kind === 'expense')

  // В статистике группа покупок — это ОДНА трата, а не пачка продуктов
  const groupsById = new Map((input.groups ?? []).map((group) => [group.id, group]))
  const groupedTotals = new Map<string, number>()
  for (const entry of expenses) {
    if (!entry.groupId) continue
    groupedTotals.set(entry.groupId, (groupedTotals.get(entry.groupId) ?? 0) + entry.amountCents)
  }
  const purchaseCount = expenses.filter((entry) => !entry.groupId).length + groupedTotals.size
  const expenseCents = curTotals.spentCents
  const incomeCents = curTotals.incomeCents
  const saldoCents = incomeCents - expenseCents
  const avgCheckCents = purchaseCount > 0 ? Math.round(expenseCents / purchaseCount) : 0

  /*
   * Для легенды кольца и раскрытия позиций группа должна быть ОДНОЙ записью.
   * Иначе покупки группы видны и под своей категорией, и под группой — визуальный дубль.
   */
  const effectiveExpenses: Entry[] = [
    ...expenses.filter((entry) => !entry.groupId),
    ...[...groupedTotals.entries()].map(([groupId, totalCents]) => {
      const group = groupsById.get(groupId)
      const members = expenses.filter((entry) => entry.groupId === groupId)
      const newest = members.sort((a, b) => (a.date < b.date ? 1 : -1))[0]
      return {
        id: `group-${groupId}`,
        kind: 'expense' as const,
        amountCents: totalCents,
        date: newest?.date ?? range.start,
        createdAt: newest?.createdAt ?? Date.now(),
        updatedAt: newest?.updatedAt ?? Date.now(),
        categoryId: `group-${groupId}`,
        title: group?.title ?? 'Группа покупок',
        source: 'manual' as const,
      }
    }),
  ]

  // Для раскрытия группы в легенде показываем её настоящие покупки по датам
  const groupEntries: Record<string, Entry[]> = {}
  for (const [groupId] of groupedTotals) {
    groupEntries[groupId] = expenses
      .filter((entry) => entry.groupId === groupId)
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
  }

  const slices = groupAwareSlices(expenses, categories, groupsById)
  const slicePercents = percentShares(slices.map((s) => s.totalCents))

  const buckets = spendBuckets(period, range, current)
  let peak: Bucket | null = null
  for (const bucket of buckets) {
    if (bucket.spentCents > 0 && (!peak || bucket.spentCents > peak.spentCents)) peak = bucket
  }

  const spentDates = new Set(expenses.map((e) => e.date))
  const { elapsed: daysElapsed, quiet: daysWithoutSpending } = countDays(range, today, spentDates)
  // Дневную норму показываем в целых рублях: копейки в «среднем за день» — шум.
  const dailyAvgCents =
    daysElapsed > 0 ? Math.round(expenseCents / daysElapsed / 100) * 100 : 0

  const prevCategoryTotals = new Map<string, number>()
  for (const slice of groupAwareSlices(prevExpenses, categories, groupsById)) {
    prevCategoryTotals.set(slice.categoryId, slice.totalCents)
  }

  return {
    range,
    periodLabel: periodLabel(period, range),
    comparisonPhrase: comparisonPhrase(period),
    hasData: purchaseCount >= MIN_PURCHASES,
    purchaseCount,
    expenseCents,
    incomeCents,
    saldoCents,
    avgCheckCents,
    expenseDelta: makeDelta(expenseCents, prevTotals.spentCents),
    incomeDelta: makeDelta(incomeCents, prevTotals.incomeCents),
    slices,
    slicePercents,
    expenses: effectiveExpenses,
    groupEntries,
    bucketUnit: period === 'year' ? 'month' : 'day',
    buckets,
    peak,
    topProducts: topProducts(receiptItems, expenses),
    priciest: pickPriciest(expenses, groupedTotals, groupsById),
    daysElapsed,
    daysWithoutSpending,
    dailyAvgCents,
    insights: buildInsights({
      period,
      slices,
      prevCategoryTotals,
      expenseCents,
      dailyAvgCents,
      daysElapsed,
      daysWithoutSpending,
    }),
  }
}
