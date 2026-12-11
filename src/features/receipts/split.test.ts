import { describe, expect, it } from 'vitest'
import type { FamilyMember } from '@/db/types'
import { buildEntries, isIncluded, totalsOf, type DraftItem } from './split'

const member = (id: string, name: string): FamilyMember => ({
  id,
  name,
  archived: 0,
  sort: 1,
  createdAt: 1,
  updatedAt: 1,
})

const family = [member('m1', 'Аня'), member('m2', 'Петя')]

const item = (over: Partial<DraftItem> = {}): DraftItem => ({
  name: 'Яблоко сезонное 1кг',
  qty: 0.95,
  unitCents: 3567,
  sumCents: 3389,
  memberIds: [],
  ...over,
})

describe('buildEntries: одна запись на позицию', () => {
  const items = [
    item({ name: 'Яйца', sumCents: 2389, memberIds: ['m1'], categoryId: 'exp-food' }),
    item({ name: 'Хлеб', sumCents: 5959, categoryId: 'exp-food' }),
    item({ name: 'Пакет', sumCents: 9 }),
  ]

  it('создаёт по записи на каждую включённую позицию', () => {
    expect(buildEntries(items, family)).toHaveLength(3)
  })

  it('моя доля — из суммы, остальное уходит в memberShares', () => {
    const [eggs, bread, bag] = buildEntries(items, family)
    // 2389 на двоих: 1195 мне, 1194 Ане
    expect(eggs?.amountCents).toBe(1195)
    expect(eggs?.memberShares).toEqual([{ memberId: 'm1', amountCents: 1194 }])
    expect(eggs?.familyTotalCents).toBe(2389)
    expect(bread?.amountCents).toBe(5959)
    expect(bread?.memberShares).toEqual([])
    expect(bag?.amountCents).toBe(9)
  })

  it('переносит название, категорию и подпись о делении', () => {
    const [eggs, bread] = buildEntries(items, family)
    expect(eggs?.title).toBe('Яйца')
    expect(eggs?.categoryId).toBe('exp-food')
    expect(eggs?.note).toMatch(/1\/2/)
    expect(eggs?.note).toMatch(/Аня/)
    expect(bread?.note).toBeUndefined()
  })

  it('несколько человек: 5959 на троих без потери копеек', () => {
    const [entry] = buildEntries([item({ name: 'Хлеб', sumCents: 5959, memberIds: ['m1', 'm2'] })], family)
    expect(entry?.amountCents).toBe(1987)
    expect(entry?.memberShares).toEqual([
      { memberId: 'm1', amountCents: 1986 },
      { memberId: 'm2', amountCents: 1986 },
    ])
  })
})

describe('totalsOf', () => {
  it('считает сумму позиций, мою долю и долг семьи', () => {
    const t = totalsOf([
      item({ sumCents: 2389, memberIds: ['m1'] }),
      item({ sumCents: 5959 }),
      item({ sumCents: 600, memberIds: ['m1', 'm2'] }),
    ])
    expect(t.itemsCents).toBe(2389 + 5959 + 600)
    expect(t.shareCents).toBe(1195 + 5959 + 200)
    expect(t.debtCents).toBe(1194 + 400)
    expect(t.includedCount).toBe(3)
  })
})

describe('вычеркнуть позицию из чека', () => {
  it('исключённая позиция не попадает в записи', () => {
    const entries = buildEntries(
      [item({ name: 'Яйца', included: false }), item({ name: 'Хлеб', sumCents: 5959 })],
      family,
    )
    expect(entries).toHaveLength(1)
    expect(entries[0]!.title).toBe('Хлеб')
  })

  it('суммы показывают исключённое и то, что сохраним', () => {
    const t = totalsOf([
      item({ sumCents: 1000, memberIds: ['m1'] }),
      item({ sumCents: 500, included: false }),
    ])
    expect(t.itemsCents).toBe(1500)
    expect(t.excludedCents).toBe(500)
    expect(t.shareCents).toBe(500)
    expect(t.debtCents).toBe(500)
    expect(t.includedCount).toBe(1)
    expect(isIncluded({ ...item(), included: false })).toBe(false)
  })

  it('если исключить всё — сохранять нечего', () => {
    const t = totalsOf([item({ included: false }), item({ included: false })])
    expect(t.includedCount).toBe(0)
    expect(t.shareCents).toBe(0)
    expect(t.debtCents).toBe(0)
  })
})
