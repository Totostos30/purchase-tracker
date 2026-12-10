import { describe, expect, it } from 'vitest'
import type { Entry } from '@/db/types'
import { buildMonthSections } from '@/features/history/months'

let seq = 0
function entry(partial: Partial<Entry> & Pick<Entry, 'kind' | 'amountCents' | 'date'>): Entry {
  seq += 1
  return {
    id: `h${seq}`,
    createdAt: 1_800_000_000_000 + seq,
    updatedAt: 1_800_000_000_000 + seq,
    source: 'manual',
    ...partial,
  }
}

describe('группировка истории по месяцам и дням', () => {
  it('новые месяцы сверху, внутри месяца дни от новых к старым', () => {
    const months = buildMonthSections([
      entry({ kind: 'expense', amountCents: 100, date: '2026-11-03' }),
      entry({ kind: 'expense', amountCents: 200, date: '2026-12-04' }),
      entry({ kind: 'expense', amountCents: 300, date: '2026-12-04' }),
      entry({ kind: 'expense', amountCents: 400, date: '2026-12-09' }),
    ])

    expect(months.map((m) => m.key)).toEqual(['2026-12', '2026-11'])
    expect(months[0]!.label).toBe('декабрь 2026')
    expect(months[0]!.days.map((d) => d.date)).toEqual(['2026-12-09', '2026-12-04'])
    // два дня декабря: 400 + (200 + 300)
    expect(months[0]!.spentCents).toBe(900)
    expect(months[0]!.days[1]!.entries).toHaveLength(2)
  })

  it('доходы и траты считаются раздельно, прочие операции в суммы не входят', () => {
    const [month] = buildMonthSections([
      entry({ kind: 'expense', amountCents: 1000, date: '2026-12-01' }),
      entry({ kind: 'income', amountCents: 8000, date: '2026-12-02' }),
      entry({ kind: 'save_in', amountCents: 500, date: '2026-12-03' }),
      entry({ kind: 'loan_out', amountCents: 700, date: '2026-12-04' }),
    ])

    expect(month!.spentCents).toBe(1000)
    expect(month!.incomeCents).toBe(8000)
    expect(month!.days).toHaveLength(4)
  })

  it('пустой список — пустая лента, а не «январь 1970»', () => {
    expect(buildMonthSections([])).toEqual([])
  })
})
