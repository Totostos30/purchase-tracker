import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { ensureIcons } from './ensureIcons'
import { seedCategories } from './seed'

/** Тестовая база в памяти: Dexie умеет работать без IndexedDB через фейк */
beforeEach(async () => {
  await db.open()
  await db.entries.clear()
  await db.categories.clear()
  await db.pots.clear()
  await db.groups.clear()
})

describe('ensureIcons', () => {
  it('пустая база не требует правок', async () => {
    expect(await ensureIcons()).toBe(0)
  })

  it('категория со старым эмодзи получает иконку, эмодзи исчезает', async () => {
    await db.categories.bulkPut(seedCategories().slice(0, 1))
    await db.table('categories').put({ id: 'old', name: 'Старая', emoji: '🛒', color: '#000', kind: 'expense', sort: 99, archived: 0 })

    const changed = await ensureIcons()
    expect(changed).toBeGreaterThanOrEqual(1)

    const row = (await db.categories.get('old')) as unknown as Record<string, unknown>
    expect(row.icon).toBe('shopping-cart')
    expect('emoji' in row).toBe(false)
  })

  it('копилки и группы тоже переводятся', async () => {
    await db.pots.add({
      id: 'p1',
      title: 'Накопления',
      emoji: '🎯',
      color: '#000',
      targetCents: 0,
      sort: 10,
      archived: 0,
      createdAt: 1,
      updatedAt: 1,
    } as never)
    await db.groups.add({ id: 'g1', title: 'Готовка', emoji: '🍲', createdAt: 1, updatedAt: 1 } as never)

    await ensureIcons()

    expect(((await db.pots.get('p1')) as unknown as Record<string, unknown>).icon).toBe('target')
    expect(((await db.groups.get('g1')) as unknown as Record<string, unknown>).icon).toBe('cooking-pot')
  })

  it('повторный запуск ничего не меняет', async () => {
    await ensureIcons()
    expect(await ensureIcons()).toBe(0)
  })
})
