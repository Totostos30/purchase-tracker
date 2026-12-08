import { describe, expect, it } from 'vitest'
import type { Category, Entry, Group } from '@/db/types'
import { buildStats } from './aggregate'

const TODAY = '2026-12-04'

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
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 10, archived: 0 },
  { id: 'exp-cafe', name: 'Кафе', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 20, archived: 0 },
]

const groups: Group[] = [
  { id: 'g1', title: 'Готовка еды', icon: 'cooking-pot', color: '#3f7d58', createdAt: 1, updatedAt: 1 },
]

const entries: Entry[] = [
  entry({ kind: 'expense', amountCents: 40000, date: '2026-12-02', groupId: 'g1', categoryId: 'exp-food', title: 'Пятёрочка' }),
  entry({ kind: 'expense', amountCents: 20000, date: '2026-12-03', groupId: 'g1', categoryId: 'exp-food', title: 'Магнит' }),
  entry({ kind: 'expense', amountCents: 30000, date: '2026-12-04', categoryId: 'exp-cafe', title: 'Кафе «Sage»' }),
]

const stats = buildStats({ period: 'month', today: TODAY, entries, categories, receiptItems: [], groups })

describe('статистика и группы покупок', () => {
  it('группа считается одной тратой, а не пачкой продуктов', () => {
    expect(stats.expenseCents).toBe(90000)
    // группа «Готовка еды» + обычная покупка = 2 траты
    expect(stats.purchaseCount).toBe(2)
    expect(stats.avgCheckCents).toBe(45000)
  })

  it('самая дорогая покупка — группа, если она дороже любой отдельной записи', () => {
    expect(stats.priciest?.title).toBe('Готовка еды')
    expect(stats.priciest?.amountCents).toBe(60000)
  })

  it('группа показывается отдельной позицией, а не размазана по категориям', () => {
    // Продукты: только «Кафе» не входит, а продукты целиком ушли в группу
    expect(stats.slices.map((slice) => slice.name)).toContain('Готовка еды')
    const group = stats.slices.find((slice) => slice.name === 'Готовка еды')
    expect(group?.totalCents).toBe(60000)
    expect(group?.count).toBe(2)
    expect(group?.icon).toBe('cooking-pot')

    // Продукты отдельной позицией не появляются: их покупки внутри группы
    expect(stats.slices.some((slice) => slice.name === 'Продукты')).toBe(false)

    // Кафе остаётся обычной категорией
    expect(stats.slices.find((slice) => slice.name === 'Кафе')?.totalCents).toBe(30000)

    // Сумма долей = 100 %
    expect(stats.slicePercents.reduce((sum, value) => sum + value, 0)).toBe(100)
  })

  it('без групп ничего не меняется', () => {
    const plain = entries.map((item) => ({ ...item, groupId: undefined }))
    const withoutGroups = buildStats({
      period: 'month',
      today: TODAY,
      entries: plain,
      categories,
      receiptItems: [],
      groups: [],
    })
    expect(withoutGroups.purchaseCount).toBe(3)
    expect(withoutGroups.avgCheckCents).toBe(30000)
    expect(withoutGroups.priciest?.amountCents).toBe(40000)
  })
})
