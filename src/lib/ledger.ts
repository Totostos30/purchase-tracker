import type { Category, Entry, EntryKind, Loan } from '@/db/types'
import { daysBetween, type ISODate } from '@/lib/date'

/**
 * Чистая арифметика денег. Никаких обращений к БД — только данные на входе,
 * поэтому всё это покрывается юнит-тестами.
 */

/** Как запись меняет свободные деньги: покупка уводит в минус, доход — в плюс. */
export function cashDelta(e: Pick<Entry, 'kind' | 'amountCents'>): number {
  const a = e.amountCents
  switch (e.kind) {
    case 'expense':
    case 'save_in':
    case 'loan_out':
    case 'loan_in_repaid':
      return -a
    case 'income':
    case 'save_out':
    case 'loan_out_back':
    case 'loan_in':
      return a
  }
}

export function isPurchase(e: Pick<Entry, 'kind'>): boolean {
  return e.kind === 'expense'
}

export function isIncome(e: Pick<Entry, 'kind'>): boolean {
  return e.kind === 'income'
}

export interface Totals {
  /** Доходы (стипендия, переводы, подработка) */
  incomeCents: number
  /** Покупки */
  spentCents: number
  /** Чистое пополнение копилок */
  savedNetCents: number
  /** Чистый отток в долги «я дал» */
  lentNetCents: number
  /** Чистый приток из долгов «мне дали» */
  borrowedNetCents: number
  /** Итоговое изменение свободных денег */
  netCents: number
}

export function totals(entries: readonly Entry[]): Totals {
  const t: Totals = {
    incomeCents: 0,
    spentCents: 0,
    savedNetCents: 0,
    lentNetCents: 0,
    borrowedNetCents: 0,
    netCents: 0,
  }

  for (const e of entries) {
    t.netCents += cashDelta(e)
    switch (e.kind) {
      case 'income':
        t.incomeCents += e.amountCents
        break
      case 'expense':
        t.spentCents += e.amountCents
        break
      case 'save_in':
        t.savedNetCents += e.amountCents
        break
      case 'save_out':
        t.savedNetCents -= e.amountCents
        break
      case 'loan_out':
        t.lentNetCents += e.amountCents
        break
      case 'loan_out_back':
        t.lentNetCents -= e.amountCents
        break
      case 'loan_in':
        t.borrowedNetCents += e.amountCents
        break
      case 'loan_in_repaid':
        t.borrowedNetCents -= e.amountCents
        break
    }
  }

  return t
}

export interface DayBucket {
  date: ISODate
  entries: Entry[]
  spentCents: number
  incomeCents: number
}

/** Группировка ленты по дням: новые дни сверху, внутри дня — новые записи сверху. */
export function groupByDay(entries: readonly Entry[]): DayBucket[] {
  const map = new Map<ISODate, DayBucket>()

  for (const e of entries) {
    let bucket = map.get(e.date)
    if (!bucket) {
      bucket = { date: e.date, entries: [], spentCents: 0, incomeCents: 0 }
      map.set(e.date, bucket)
    }
    bucket.entries.push(e)
    if (e.kind === 'expense') bucket.spentCents += e.amountCents
    if (e.kind === 'income') bucket.incomeCents += e.amountCents
  }

  const days = [...map.values()]
  for (const day of days) {
    day.entries.sort((a, b) => b.createdAt - a.createdAt)
  }
  days.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return days
}

export interface CategorySlice {
  categoryId: string
  name: string
  emoji: string
  color: string
  totalCents: number
  count: number
  /** доля 0..1 от общей суммы */
  share: number
}

/** Разбивка по категориям для доната и списков */
export function byCategory(
  entries: readonly Entry[],
  categories: readonly Category[],
  kind: 'expense' | 'income' = 'expense',
): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const sums = new Map<string, { total: number; count: number }>()
  let grand = 0

  for (const e of entries) {
    if (e.kind !== kind) continue
    const key = e.categoryId ?? 'unknown'
    const row = sums.get(key) ?? { total: 0, count: 0 }
    row.total += e.amountCents
    row.count += 1
    sums.set(key, row)
    grand += e.amountCents
  }

  return [...sums.entries()]
    .map(([categoryId, row]) => {
      const cat = byId.get(categoryId)
      return {
        categoryId,
        name: cat?.name ?? 'Без категории',
        emoji: cat?.emoji ?? '•',
        color: cat?.color ?? '#8a8f88',
        totalCents: row.total,
        count: row.count,
        share: grand > 0 ? row.total / grand : 0,
      }
    })
    .sort((a, b) => b.totalCents - a.totalCents)
}

/** Баланс копилки: сколько в ней сейчас */
export function potBalance(entries: readonly Entry[], potId: string): number {
  let sum = 0
  for (const e of entries) {
    if (e.potId !== potId) continue
    if (e.kind === 'save_in') sum += e.amountCents
    else if (e.kind === 'save_out') sum -= e.amountCents
  }
  return sum
}

export interface LoanState {
  repaidCents: number
  outstandingCents: number
  closed: boolean
  overdue: boolean
  /** дней до срока: отрицательное — просрочено, undefined — срок не задан */
  daysLeft?: number
}

/** Состояние долга по его платежам (платежи — записи с тем же loanId) */
export function loanState(loan: Loan, entries: readonly Entry[], today: ISODate): LoanState {
  const repayKind: EntryKind = loan.direction === 'given' ? 'loan_out_back' : 'loan_in_repaid'
  let repaid = 0
  for (const e of entries) {
    if (e.loanId === loan.id && e.kind === repayKind) repaid += e.amountCents
  }
  const outstanding = Math.max(0, loan.principalCents - repaid)
  const daysLeft = loan.dueDate ? daysBetween(today, loan.dueDate) : undefined
  return {
    repaidCents: repaid,
    outstandingCents: outstanding,
    closed: outstanding === 0,
    overdue: loan.status === 'open' && outstanding > 0 && daysLeft !== undefined && daysLeft < 0,
    ...(daysLeft !== undefined ? { daysLeft } : {}),
  }
}
