import { describe, expect, it } from 'vitest'
import type { Category, Entry } from '@/db/types'
import { groupBreakdown, groupPeriod } from '@/features/groups/groupInfo'

let seq = 0
function entry(partial: Partial<Entry> & Pick<Entry, 'amountCents' | 'date'>): Entry {
  seq += 1
  return {
    id: `g${seq}`,
    kind: 'expense',
    createdAt: 1_800_000_000_000 + seq,
    updatedAt: 1_800_000_000_000 + seq,
    source: 'manual',
    ...partial,
  }
}

const categories: Category[] = [
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 10, archived: 0 },
  { id: 'exp-cafe', name: 'Кафе', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 20, archived: 0 },
]

describe('состав группы по категориям', () => {
  it('складывает суммы по категориям и сортирует по убыванию', () => {
    const rows = groupBreakdown(
      [
        entry({ amountCents: 300, date: '2026-12-01', categoryId: 'exp-cafe' }),
        entry({ amountCents: 500, date: '2026-12-01', categoryId: 'exp-food' }),
        entry({ amountCents: 100, date: '2026-12-02', categoryId: 'exp-food' }),
      ],
      categories,
    )

    expect(rows).toHaveLength(2)
    expect(rows[0]!.key).toBe('exp-food')
    expect(rows[0]!.sum).toBe(600)
    expect(rows[0]!.category?.name).toBe('Продукты')
    expect(rows[1]!.sum).toBe(300)
  })

  it('запись без категории не теряется', () => {
    const rows = groupBreakdown([entry({ amountCents: 250, date: '2026-12-01' })], categories)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.key).toBe('unknown')
    expect(rows[0]!.category).toBeUndefined()
  })

  it('пустая группа — пустой состав', () => {
    expect(groupBreakdown([], categories)).toEqual([])
  })
})

describe('подпись периода группы', () => {
  it('один день — одна дата', () => {
    expect(groupPeriod(['2026-12-04', '2026-12-04'])).toBe('4 декабря')
  })

  it('дни внутри месяца — один месяц', () => {
    expect(groupPeriod(['2026-12-06', '2026-12-04'])).toBe('4 декабря – 06')
  })

  it('разные месяцы — обе даты с месяцами', () => {
    expect(groupPeriod(['2027-01-03', '2026-12-28'])).toBe('28 декабря – 3 января')
  })

  it('пустой список дат — пустая подпись', () => {
    expect(groupPeriod([])).toBe('')
  })
})
