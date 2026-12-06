import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { ensureSeedCategories } from './ensureSeedCategories'
import { seedCategories } from './seed'

beforeEach(async () => {
  await db.open()
  await db.categories.clear()
})

describe('ensureSeedCategories', () => {
  it('на пустой базе добавляет все встроенные категории', async () => {
    const added = await ensureSeedCategories()
    expect(added).toBe(seedCategories().length)
    expect(await db.categories.count()).toBe(seedCategories().length)
  })

  it('второй запуск ничего не добавляет', async () => {
    await ensureSeedCategories()
    expect(await ensureSeedCategories()).toBe(0)
  })

  it('добавляет только недостающие и не трогает существующие', async () => {
    const all = seedCategories()
    const [first] = all
    await db.categories.add({ ...first!, name: 'Моё название' })

    const added = await ensureSeedCategories()
    expect(added).toBe(all.length - 1)

    const renamed = await db.categories.get(first!.id)
    expect(renamed?.name).toBe('Моё название')
  })

  it('новые категории ухода и бытовых средств появляются', async () => {
    await ensureSeedCategories()
    const ids = (await db.categories.toArray()).map((category) => category.id)
    expect(ids).toContain('exp-care')
    expect(ids).toContain('exp-household')
  })
})
