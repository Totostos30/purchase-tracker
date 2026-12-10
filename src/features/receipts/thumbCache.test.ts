import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import {
  MAX_RECEIPT_PHOTOS,
  clearThumbs,
  getThumb,
  pruneThumbs,
  thumbKey,
} from '@/features/receipts/thumbCache'

function row(index: number) {
  return {
    key: `receipt-${String(index).padStart(2, '0')}.jpg`,
    name: `receipt-${String(index).padStart(2, '0')}.jpg`,
    blob: new Blob([`thumb-${index}`], { type: 'image/jpeg' }),
    width: 320,
    height: 240,
    createdAt: index,
  }
}

describe('кэш миниатюр чеков', () => {
  beforeEach(async () => {
    await db.open()
    await db.thumbnails.clear()
  })

  it('ключ миниатюры — имя файла', () => {
    expect(thumbKey({ name: 'receipt-2026-12-10-120000.jpg' })).toBe('receipt-2026-12-10-120000.jpg')
    expect(MAX_RECEIPT_PHOTOS).toBe(9)
  })

  it('хранит и отдаёт миниатюру', async () => {
    await db.thumbnails.put(row(1))
    const thumb = await getThumb(row(1).key)
    expect(thumb?.width).toBe(320)
    expect(await thumb?.blob.text()).toBe('thumb-1')
    expect(await getThumb('нет-такого.jpg')).toBeNull()
  })

  it('оставляет только последние 9 миниатюр', async () => {
    for (let index = 1; index <= 12; index += 1) await db.thumbnails.put(row(index))
    expect(await db.thumbnails.count()).toBe(12)

    await pruneThumbs()
    expect(await db.thumbnails.count()).toBe(MAX_RECEIPT_PHOTOS)
    expect(await getThumb(row(3).key)).toBeNull()
    expect(await getThumb(row(4).key)).not.toBeNull()
    expect(await getThumb(row(12).key)).not.toBeNull()
  })

  it('вытесняет по имени файла, а не по времени записи в кэш', async () => {
    for (let index = 1; index <= 9; index += 1) await db.thumbnails.put(row(index))
    // «старый» по имени, но только что перезаписан
    await db.thumbnails.put({ ...row(1), createdAt: 999 })
    // «новый» по имени, но записан раньше всех
    await db.thumbnails.put({ ...row(10), createdAt: 0 })

    await pruneThumbs()
    expect(await getThumb(row(1).key)).toBeNull()
    expect(await getThumb(row(10).key)).not.toBeNull()
  })

  it('очистка убирает все миниатюры', async () => {
    await db.thumbnails.put(row(1))
    await clearThumbs()
    expect(await db.thumbnails.count()).toBe(0)
  })
})
