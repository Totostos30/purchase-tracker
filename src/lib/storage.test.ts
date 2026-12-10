import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '@/db/db'
import type { Receipt } from '@/db/types'
import { clearOldPhotos, humanBytes, photoUsage } from '@/lib/storage'

const receipt = (id: string, photoId: string): Receipt => ({
  id,
  entryId: `e-${id}`,
  source: 'ocr',
  photoId,
  createdAt: 1,
})

async function clear() {
  await Promise.all([db.photos.clear(), db.receipts.clear()])
}

describe('фото чеков и место на устройстве', () => {
  beforeEach(clear)

  it('человеческий размер файла', () => {
    expect(humanBytes(0)).toBe('0 КБ')
    expect(humanBytes(900)).toBe('900 Б')
    expect(humanBytes(1024)).toBe('1 КБ')
    expect(humanBytes(1024 * 1024 * 12.5)).toBe('12,5 МБ')
  })

  it('считает количество и суммарный вес фото', async () => {
    await db.photos.bulkPut([
      { id: 'p1', blob: new Blob(['x'.repeat(1000)]), width: 10, height: 10, createdAt: 1 },
      { id: 'p2', blob: new Blob(['y'.repeat(2000)]), width: 10, height: 10, createdAt: 2 },
    ])

    const usage = await photoUsage()
    expect(usage.count).toBe(2)
    expect(usage.bytes).toBe(3000)
  })

  it('удаляет только старые фото, покупки и чеки остаются', async () => {
    await db.photos.bulkPut([
      { id: 'old', blob: new Blob(['old']), width: 1, height: 1, createdAt: Date.parse('2020-01-01T00:00:00') },
      { id: 'fresh', blob: new Blob(['fresh']), width: 1, height: 1, createdAt: Date.now() },
    ])
    await db.receipts.bulkPut([receipt('r-old', 'old'), receipt('r-fresh', 'fresh')])

    const result = await clearOldPhotos(6)

    expect(result.removed).toBe(1)
    expect(result.freedBytes).toBe(3)
    expect((await db.photos.toArray()).map((photo) => photo.id)).toEqual(['fresh'])

    // Чек остаётся, но ссылка на удалённое фото не висит
    expect(await db.receipts.count()).toBe(2)
    expect((await db.receipts.get('r-old'))?.photoId).toBeUndefined()
    expect((await db.receipts.get('r-fresh'))?.photoId).toBe('fresh')
  })

  it('если удалять нечего — ничего не ломается', async () => {
    await db.photos.put({ id: 'fresh', blob: new Blob(['f']), width: 1, height: 1, createdAt: Date.now() })
    const result = await clearOldPhotos(12)
    expect(result.removed).toBe(0)
    expect(await db.photos.count()).toBe(1)
  })
})
