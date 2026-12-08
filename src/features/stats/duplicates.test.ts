import { describe, expect, it } from 'vitest'
import type { Category, Entry, Group } from '@/db/types'
import { buildStats } from '@/features/stats/aggregate'

const TODAY = '2026-12-08'
let seq = 0
function entry(over: Partial<Entry> & Pick<Entry, 'kind' | 'amountCents'>): Entry {
  seq += 1
  return {
    id: `e${seq}`,
    date: TODAY,
    createdAt: 1_700_000_000_000 + seq,
    updatedAt: 1_700_000_000_000 + seq,
    source: 'manual',
    ...over,
  }
}

const categories: Category[] = [
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 1, archived: 0 },
  { id: 'exp-cafe', name: 'Кафе', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 2, archived: 0 },
]

describe('дубликаты групп и категорий с одинаковым названием', () => {
  it('группа «Продукты» и категория «Продукты» не удваивают траты', () => {
    const groups: Group[] = [
      { id: 'g1', title: 'Продукты', icon: 'cooking-pot', color: '#3f7d58', createdAt: 1, updatedAt: 1 },
    ]
    const entries: Entry[] = [
      entry({ kind: 'expense', amountCents: 40000, groupId: 'g1', categoryId: 'exp-food', title: 'Пятёрочка' }),
      entry({ kind: 'expense', amountCents: 20000, groupId: 'g1', categoryId: 'exp-food', title: 'Магнит' }),
      entry({ kind: 'expense', amountCents: 30000, categoryId: 'exp-cafe', title: 'Кафе' }),
    ]

    const stats = buildStats({ period: 'month', today: TODAY, entries, categories, receiptItems: [], groups })
    const sliceSum = stats.slices.reduce((sum, slice) => sum + slice.totalCents, 0)

    console.log('slices:', stats.slices.map((s) => `${s.name}=${s.totalCents}`).join(', '))
    console.log('expenseCents:', stats.expenseCents, 'sliceSum:', sliceSum)

    expect(sliceSum).toBe(stats.expenseCents)
    expect(stats.slices.filter((slice) => slice.name === 'Продукты')).toHaveLength(1)
  })

  it('в деталях группа — одна запись, покупки внутри не дублируются', () => {
    const groups: Group[] = [
      { id: 'g1', title: 'Готовка еды', icon: 'cooking-pot', color: '#3f7d58', createdAt: 1, updatedAt: 1 },
    ]
    const entries: Entry[] = [
      entry({ kind: 'expense', amountCents: 40000, groupId: 'g1', categoryId: 'exp-food', title: 'Пятёрочка' }),
      entry({ kind: 'expense', amountCents: 20000, groupId: 'g1', categoryId: 'exp-food', title: 'Магнит' }),
      entry({ kind: 'expense', amountCents: 30000, categoryId: 'exp-cafe', title: 'Кафе' }),
    ]

    const stats = buildStats({ period: 'month', today: TODAY, entries, categories, receiptItems: [], groups })

    // В списке деталей только 2 записи: группа целиком и кафе
    expect(stats.expenses).toHaveLength(2)
    const groupRow = stats.expenses.find((item) => item.id === 'group-g1')
    expect(groupRow?.amountCents).toBe(60000)
    expect(groupRow?.title).toBe('Готовка еды')
    // Отдельных покупок из группы в списке нет — дубля быть не должно
    expect(stats.expenses.some((item) => item.title === 'Пятёрочка')).toBe(false)

    // И категория «Продукты» в кольце не появляется
    expect(stats.slices.some((slice) => slice.name === 'Продукты')).toBe(false)
  })

  it('разные категории внутри одной группы — группа одной позицией', () => {
    const groups: Group[] = [
      { id: 'g1', title: 'Закупка', icon: 'receipt', color: '#3f7d58', createdAt: 1, updatedAt: 1 },
    ]
    const entries: Entry[] = [
      entry({ kind: 'expense', amountCents: 40000, groupId: 'g1', categoryId: 'exp-food' }),
      entry({ kind: 'expense', amountCents: 10000, groupId: 'g1', categoryId: 'exp-cafe' }),
      entry({ kind: 'expense', amountCents: 5000, categoryId: 'exp-food' }),
    ]

    const stats = buildStats({ period: 'month', today: TODAY, entries, categories, receiptItems: [], groups })
    const sliceSum = stats.slices.reduce((sum, slice) => sum + slice.totalCents, 0)
    console.log('slices:', stats.slices.map((s) => `${s.name}=${s.totalCents}`).join(', '))

    expect(sliceSum).toBe(stats.expenseCents)
    expect(stats.slices.find((slice) => slice.name === 'Продукты')?.totalCents).toBe(5000)
    expect(stats.slices.find((slice) => slice.name === 'Закупка')?.totalCents).toBe(50000)
  })
})
