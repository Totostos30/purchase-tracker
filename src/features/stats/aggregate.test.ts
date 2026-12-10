import { describe, expect, it } from 'vitest'
import type { Category, Entry, ReceiptItem } from '@/db/types'
import {
  buildStats,
  comparisonPhrase,
  customPeriodRange,
  deltaPhrase,
  makeDelta,
  percentShares,
  periodLabel,
  periodRange,
  spendBuckets,
  statsRange,
  topProducts,
} from '@/features/stats/aggregate'

const TODAY = '2026-12-06'

let seq = 0
function entry(partial: Partial<Entry> & Pick<Entry, 'kind' | 'amountCents'>): Entry {
  seq += 1
  return {
    id: `e${seq}`,
    date: '2026-12-04',
    createdAt: 1_700_000_000_000 + seq,
    updatedAt: 1_700_000_000_000 + seq,
    source: 'manual',
    ...partial,
  }
}

const categories: Category[] = [
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 10, archived: 0 },
  { id: 'exp-cafe', name: 'Кафе', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 20, archived: 0 },
  { id: 'exp-transport', name: 'Транспорт', icon: 'bus', color: '#3a6fa4', kind: 'expense', sort: 30, archived: 0 },
]

describe('periodRange / periodLabel', () => {
  it('месяц: календарные границы и такой же прошлый месяц', () => {
    const range = periodRange('month', TODAY)
    expect(range).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
      prevStart: '2026-11-01',
      prevEnd: '2026-11-30',
    })
    expect(periodLabel('month', range)).toBe('1–31 декабря')
  })

  it('неделя начинается с понедельника и сравнивается с прошлой неделей', () => {
    const range = periodRange('week', TODAY) // 6 декабря 2026 — воскресенье
    expect(range.start).toBe('2026-11-30')
    expect(range.end).toBe('2026-12-06')
    expect(range.prevStart).toBe('2026-11-23')
    expect(range.prevEnd).toBe('2026-11-29')
    expect(periodLabel('week', range)).toBe('30 ноября – 6 декабря')
  })

  it('год: 12 месяцев и прошлый год целиком', () => {
    const range = periodRange('year', TODAY)
    expect(range.start).toBe('2026-01-01')
    expect(range.end).toBe('2026-12-31')
    expect(range.prevStart).toBe('2025-01-01')
    expect(range.prevEnd).toBe('2025-12-31')
    expect(periodLabel('year', range)).toBe('2026 год')
  })
})

describe('percentShares', () => {
  it('округлённые доли всегда дают ровно 100%', () => {
    const percents = percentShares([100, 100, 100])
    expect(percents).toEqual([34, 33, 33])
    expect(percents.reduce((a, b) => a + b, 0)).toBe(100)
  })

  it('пустой и нулевой набор не делятся на ноль', () => {
    expect(percentShares([])).toEqual([])
    expect(percentShares([0, 0])).toEqual([0, 0])
  })
})

describe('deltaPhrase', () => {
  it('направление называется словом', () => {
    expect(deltaPhrase(makeDelta(123000, 100000))).toBe('на 23% больше')
    expect(deltaPhrase(makeDelta(77000, 100000))).toBe('на 23% меньше')
    expect(deltaPhrase(makeDelta(100000, 100000))).toBe('столько же')
  })

  it('без прошлого периода процентов не выдумывает', () => {
    expect(deltaPhrase(makeDelta(5000, 0))).toBeNull()
  })
})

describe('spendBuckets', () => {
  it('месяц — по столбику на день, сумма совпадает с расходами', () => {
    const range = periodRange('month', TODAY)
    const entries = [
      entry({ kind: 'expense', amountCents: 10000, date: '2026-12-01' }),
      entry({ kind: 'expense', amountCents: 20000, date: '2026-12-01' }),
      entry({ kind: 'expense', amountCents: 30000, date: '2026-12-05' }),
      entry({ kind: 'income', amountCents: 900000, date: '2026-12-02' }),
    ]
    const buckets = spendBuckets('month', range, entries)
    expect(buckets).toHaveLength(31)
    expect(buckets[0]?.spentCents).toBe(30000)
    expect(buckets[4]?.spentCents).toBe(30000)
    expect(buckets.reduce((sum, b) => sum + b.spentCents, 0)).toBe(60000)
  })

  it('год — 12 столбиков по месяцам', () => {
    const range = periodRange('year', TODAY)
    const buckets = spendBuckets('year', range, [
      entry({ kind: 'expense', amountCents: 10000, date: '2026-01-10' }),
      entry({ kind: 'expense', amountCents: 20000, date: '2026-12-04' }),
    ])
    expect(buckets).toHaveLength(12)
    expect(buckets[0]?.label).toBe('январь')
    expect(buckets[0]?.spentCents).toBe(10000)
    expect(buckets[11]?.spentCents).toBe(20000)
  })
})

describe('buildStats', () => {
  const entries: Entry[] = [
    entry({ kind: 'expense', amountCents: 10000, date: '2026-12-01', categoryId: 'exp-food', title: 'Пятёрочка' }),
    entry({ kind: 'expense', amountCents: 20000, date: '2026-12-04', categoryId: 'exp-food', title: 'Магнит' }),
    entry({ kind: 'expense', amountCents: 30000, date: '2026-12-05', categoryId: 'exp-cafe', title: 'Кафе «Sage»' }),
    entry({ kind: 'income', amountCents: 800000, date: '2026-12-02', title: 'Стипендия' }),
    entry({ kind: 'expense', amountCents: 20000, date: '2026-11-10', categoryId: 'exp-food', title: 'Пятёрочка' }),
    entry({ kind: 'expense', amountCents: 10000, date: '2026-11-12', categoryId: 'exp-cafe', title: 'Кафе «Sage»' }),
  ]

  const stats = buildStats({
    period: 'month',
    today: TODAY,
    entries,
    categories,
    receiptItems: [],
  })

  it('KPI — это сумма записей периода', () => {
    expect(stats.expenseCents).toBe(60000)
    expect(stats.incomeCents).toBe(800000)
    expect(stats.saldoCents).toBe(740000)
    expect(stats.purchaseCount).toBe(3)
    expect(stats.avgCheckCents).toBe(20000)
    expect(stats.expenseCents).toBe(
      entries
        .filter((e) => e.kind === 'expense' && e.date >= '2026-12-01' && e.date <= '2026-12-31')
        .reduce((sum, e) => sum + e.amountCents, 0),
    )
  })

  it('сравнение берёт прошлый месяц и считает Δ в процентах и деньгах', () => {
    expect(stats.expenseDelta.prevCents).toBe(30000)
    expect(stats.expenseDelta.diffCents).toBe(30000)
    expect(stats.expenseDelta.pct).toBeCloseTo(1)
    expect(stats.incomeDelta.pct).toBeNull()
  })

  it('доли доната дают ровно 100%', () => {
    const sum = stats.slicePercents.reduce((a, b) => a + b, 0)
    expect(sum).toBe(100)
    expect(stats.slices).toHaveLength(2)
    expect(stats.slicePercents[0]).toBe(50)
  })

  it('дни и средние считаются по прошедшим дням', () => {
    expect(stats.daysElapsed).toBe(6)
    expect(stats.daysWithoutSpending).toBe(3)
    expect(stats.dailyAvgCents).toBe(10000)
  })

  it('инсайты — факты из данных', () => {
    const texts = stats.insights.map((i) => i.text)
    expect(texts).toContain('Кафе: на 200% больше, чем в прошлом месяце')
    expect(texts).toContain('Тратил в среднем 100\u00a0₽ в день')
    expect(texts).toContain('3 дня без трат')
    expect(stats.insights.length).toBeGreaterThanOrEqual(2)
    expect(stats.insights.length).toBeLessThanOrEqual(4)
  })

  it('без данных не падает и не показывает графики', () => {
    const empty = buildStats({
      period: 'month',
      today: TODAY,
      entries: [],
      categories: [],
      receiptItems: [],
    })

    expect(empty.hasData).toBe(false)
    expect(empty.expenseCents).toBe(0)
    expect(empty.avgCheckCents).toBe(0)
    expect(empty.slices).toEqual([])
    expect(empty.buckets).toHaveLength(31)
    expect(empty.peak).toBeNull()
    expect(empty.priciest).toBeNull()
    expect(empty.insights).toEqual([])
  })
})

describe('топы', () => {
  it('продукты считаются по количеству и только по записям периода', () => {
    const periodEntries = [
      entry({ kind: 'expense', amountCents: 10000, id: 'a', date: '2026-12-01' }),
      entry({ kind: 'expense', amountCents: 10000, id: 'b', date: '2026-12-02' }),
    ]
    const items: ReceiptItem[] = [
      { id: 'i1', entryId: 'a', name: 'Молоко', qty: 2, unitCents: 5000, sumCents: 10000 },
      { id: 'i2', entryId: 'b', name: 'молоко', qty: 1, unitCents: 5000, sumCents: 5000 },
      { id: 'i3', entryId: 'a', name: 'Хлеб', qty: 1, unitCents: 5000, sumCents: 5000 },
      { id: 'i4', entryId: 'old', name: 'Сыр', qty: 9, unitCents: 5000, sumCents: 45000 },
    ]

    const rows = topProducts(items, periodEntries)
    expect(rows?.[0]).toEqual({ count: 3, name: 'Молоко' })
    expect(rows?.[1]).toEqual({ count: 1, name: 'Хлеб' })
    expect(rows?.some((r) => r.name === 'Сыр')).toBe(false)
    expect(topProducts([], periodEntries)).toBeNull()
  })
})

describe('свой диапазон дат', () => {
  it('прошлый отрезок — такой же длины сразу перед началом', () => {
    const range = customPeriodRange({ start: '2026-12-08', end: '2026-12-10' })
    expect(range.start).toBe('2026-12-08')
    expect(range.end).toBe('2026-12-10')
    expect(range.prevEnd).toBe('2026-12-07')
    expect(range.prevStart).toBe('2026-12-05')
  })

  it('подпись диапазона и фраза сравнения', () => {
    expect(periodLabel('custom', customPeriodRange({ start: '2026-12-08', end: '2026-12-10' }))).toBe(
      '8–10 декабря 2026',
    )
    expect(
      periodLabel('custom', customPeriodRange({ start: '2026-11-28', end: '2026-12-02' })),
    ).toBe('28 ноября – 2 декабря 2026')
    expect(comparisonPhrase('custom')).toBe('в предыдущем диапазоне')
  })

  it('без сохранённого диапазона падает на месяц, а не на 1970 год', () => {
    expect(statsRange('custom', TODAY)).toEqual(periodRange('month', TODAY))
  })

  it('buildStats считает свой диапазон по дням и сравнивает с прошлым отрезком', () => {
    const stats = buildStats({
      period: 'custom',
      customRange: { start: '2026-12-04', end: '2026-12-06' },
      today: TODAY,
      entries: [
        entry({ kind: 'expense', amountCents: 1000, date: '2026-12-04' }),
        entry({ kind: 'expense', amountCents: 2000, date: '2026-12-06' }),
        entry({ kind: 'expense', amountCents: 700, date: '2026-12-02' }),
      ],
      categories,
      receiptItems: [],
    })

    expect(stats.expenseCents).toBe(3000)
    expect(stats.periodLabel).toBe('4–6 декабря 2026')
    expect(stats.bucketUnit).toBe('day')
    expect(stats.buckets).toHaveLength(3)
    expect(stats.expenseDelta.prevCents).toBe(700)
  })
})
