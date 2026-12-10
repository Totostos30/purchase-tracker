import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '@/db/db'
import { resetAllData } from '@/db/reset'
import { DEFAULT_CATEGORIES } from '@/db/seed'
import type { Category, Entry } from '@/db/types'

const entry = (id: string, amountCents: number): Entry => ({
  id,
  kind: 'expense',
  amountCents,
  date: '2026-12-10',
  createdAt: 1,
  updatedAt: 1,
  source: 'manual',
})

const customCategory: Category = {
  id: 'my-own',
  name: 'Своя категория',
  icon: 'tag',
  color: '#123456',
  kind: 'expense',
  sort: 1,
  archived: 0,
}

async function fill() {
  await db.entries.bulkPut([entry('e1', 1000), entry('e2', 2000)])
  await db.categories.put(customCategory)
  await db.groups.put({ id: 'g1', title: 'Закупка', createdAt: 1, updatedAt: 1 })
  await db.pots.put({
    id: 'p1',
    title: 'Копилка',
    icon: 'target',
    color: '#2f7d5a',
    targetCents: 100,
    sort: 1,
    archived: 0,
    createdAt: 1,
    updatedAt: 1,
  })
  await db.loans.put({
    id: 'l1',
    person: 'Аня',
    direction: 'given',
    principalCents: 500,
    date: '2026-12-01',
    status: 'open',
    createdAt: 1,
    updatedAt: 1,
  })
  await db.receipts.put({ id: 'r1', entryId: 'e1', source: 'ocr', createdAt: 1 })
  await db.receiptItems.put({ id: 'i1', entryId: 'e1', name: 'Молоко', qty: 1, unitCents: 1, sumCents: 1 })
  await db.productAliases.put({ name: 'МОЛОКО', categoryId: 'my-own', hits: 1, updatedAt: 1 })
  await db.photos.put({ id: 'ph1', blob: new Blob(['x']), width: 1, height: 1, createdAt: 1 })
  await db.regulars.put({
    id: 'reg1',
    title: 'Подписка',
    amountCents: 100,
    period: 'month',
    active: 1,
    createdAt: 1,
    updatedAt: 1,
  })
  await db.aiCache.put({ hash: 'h1', payload: '{}', createdAt: 1 })
  await db.settings.put({ key: 'photoArchive', value: { name: 'Сдача' } })
}

async function counts() {
  return {
    entries: await db.entries.count(),
    categories: await db.categories.count(),
    groups: await db.groups.count(),
    pots: await db.pots.count(),
    loans: await db.loans.count(),
    receipts: await db.receipts.count(),
    receiptItems: await db.receiptItems.count(),
    productAliases: await db.productAliases.count(),
    photos: await db.photos.count(),
    regulars: await db.regulars.count(),
    aiCache: await db.aiCache.count(),
    settings: await db.settings.count(),
  }
}

describe('сброс данных', () => {
  beforeEach(async () => {
    // Чистим то, что могло остаться от других тестов
    await db.transaction(
      'rw',
      [
        db.entries,
        db.categories,
        db.groups,
        db.pots,
        db.loans,
        db.receipts,
        db.receiptItems,
        db.productAliases,
        db.photos,
        db.regulars,
        db.aiCache,
        db.settings,
      ],
      async () => {
        await Promise.all([
          db.entries.clear(),
          db.categories.clear(),
          db.groups.clear(),
          db.pots.clear(),
          db.loans.clear(),
          db.receipts.clear(),
          db.receiptItems.clear(),
          db.productAliases.clear(),
          db.photos.clear(),
          db.regulars.clear(),
          db.aiCache.clear(),
          db.settings.clear(),
        ])
      },
    )
  })

  it('удаляет все данные и возвращает встроенные категории', async () => {
    await fill()
    const result = await resetAllData()

    expect(result.entries).toBe(2)
    expect(result.photos).toBe(1)

    const after = await counts()
    expect(after.entries).toBe(0)
    expect(after.groups).toBe(0)
    expect(after.pots).toBe(0)
    expect(after.loans).toBe(0)
    expect(after.receipts).toBe(0)
    expect(after.receiptItems).toBe(0)
    expect(after.productAliases).toBe(0)
    expect(after.photos).toBe(0)
    expect(after.regulars).toBe(0)
    expect(after.aiCache).toBe(0)
    expect(after.settings).toBe(0)

    // Категории не пустые: приложение остаётся рабочим сразу после сброса
    expect(after.categories).toBe(DEFAULT_CATEGORIES.length)
    expect(result.categories).toBe(DEFAULT_CATEGORIES.length)
    expect(await db.categories.get('exp-food')).toBeTruthy()
    expect(await db.categories.get('my-own')).toBeUndefined()
  })

  it('на пустой базе сброс не падает', async () => {
    const result = await resetAllData()
    expect(result.entries).toBe(0)
    expect(result.photos).toBe(0)
    expect((await counts()).categories).toBe(DEFAULT_CATEGORIES.length)
  })
})
