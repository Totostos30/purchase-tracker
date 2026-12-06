import { describe, expect, it } from 'vitest'
import { buildEntries, clampSplit, MAX_SPLIT, shareCents, totalsOf, type DraftItem } from './split'

const item = (over: Partial<DraftItem> = {}): DraftItem => ({
  name: 'Яблоко сезонное 1кг',
  qty: 0.95,
  unitCents: 3567,
  sumCents: 3389,
  split: 1,
  ...over,
})

describe('деление позиции на части', () => {
  it('делит с округлением до копейки', () => {
    expect(shareCents(3389, 1)).toBe(3389)
    expect(shareCents(3389, 2)).toBe(1695)
    expect(shareCents(2389, 2)).toBe(1195)
    expect(shareCents(100, 3)).toBe(33)
  })

  it('не отдаёт нулевую долю', () => {
    expect(shareCents(1, 4)).toBe(1)
  })

  it('ограничивает деление диапазоном 1..4', () => {
    expect(clampSplit(0)).toBe(1)
    expect(clampSplit(-3)).toBe(1)
    expect(clampSplit(2.6)).toBe(3)
    expect(clampSplit(9)).toBe(MAX_SPLIT)
    expect(clampSplit(Number.NaN)).toBe(1)
  })
})

describe('buildEntries: одна запись на позицию', () => {
  const items = [
    item({ name: 'Яйца', sumCents: 2389, split: 2, categoryId: 'exp-food' }),
    item({ name: 'Хлеб', sumCents: 5959, split: 1, categoryId: 'exp-food' }),
    item({ name: 'Пакет', sumCents: 9, split: 4 }),
  ]

  it('создаёт по записи на каждую позицию', () => {
    const entries = buildEntries(items, 'Пятёрочка')
    expect(entries).toHaveLength(3)
  })

  it('сумма записи — это доля, а не весь ценник', () => {
    const entries = buildEntries(items, 'Пятёрочка')
    expect(entries[0]!.amountCents).toBe(1195)
    expect(entries[1]!.amountCents).toBe(5959)
    expect(entries[2]!.amountCents).toBe(2) // 0,09 ÷ 4 = 0,02 (минимум 1 копейка)
  })

  it('переносит название, магазин, категорию и пометку о делении', () => {
    const [eggs] = buildEntries(items, 'Пятёрочка')
    expect(eggs?.title).toBe('Яйца')
    expect(eggs?.place).toBe('Пятёрочка')
    expect(eggs?.categoryId).toBe('exp-food')
    expect(eggs?.split).toBe(2)
    expect(eggs?.note).toMatch(/1\/2/)
  })

  it('без деления не пишет лишние поля', () => {
    const [, bread] = buildEntries(items, 'Пятёрочка')
    expect(bread?.split).toBeUndefined()
    expect(bread?.note).toBeUndefined()
  })

  it('пустое место не попадает в записи', () => {
    const [eggs] = buildEntries(items, '   ')
    expect(eggs?.place).toBeUndefined()
  })
})

describe('totalsOf', () => {
  it('считает сумму позиций и сумму долей отдельно', () => {
    const t = totalsOf([
      item({ sumCents: 2389, split: 2 }),
      item({ sumCents: 5959, split: 1 }),
    ])
    expect(t.itemsCents).toBe(2389 + 5959)
    expect(t.shareCents).toBe(1195 + 5959)
  })
})

describe('вычеркнуть позицию из чека', () => {
  it('исключённая позиция не попадает в записи', () => {
    const entries = buildEntries(
      [item({ name: 'Яйца', included: false }), item({ name: 'Хлеб', sumCents: 5959 })],
      'Магнит',
    )
    expect(entries).toHaveLength(1)
    expect(entries[0]!.title).toBe('Хлеб')
  })

  it('суммы показывают и исключённое, и то, что сохраним', () => {
    const t = totalsOf([
      item({ sumCents: 1000, split: 2 }),
      item({ sumCents: 500, included: false }),
    ])
    expect(t.itemsCents).toBe(1500)
    expect(t.excludedCents).toBe(500)
    expect(t.shareCents).toBe(500)
    expect(t.includedCount).toBe(1)
  })

  it('если исключить всё — сохранять нечего', () => {
    const t = totalsOf([item({ included: false }), item({ included: false })])
    expect(t.includedCount).toBe(0)
    expect(t.shareCents).toBe(0)
  })
})
