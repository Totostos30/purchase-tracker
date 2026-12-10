import { db } from '@/db/db'
import { addMonths, todayISO } from '@/lib/date'

/**
 * Место на устройстве и обещание «данные не пропадут».
 *
 * Браузер/WebView вправе вытеснить IndexedDB при нехватке места, если приложение
 * не попросило persistent-хранилище. Просим на старте и показываем в настройках,
 * сколько занято и защищено ли хранилище.
 */

export interface StorageStatus {
  /** сколько занято приложением, байт (0 — браузер не умеет считать) */
  usageBytes: number
  /** квота, байт */
  quotaBytes: number
  /** хранилище помечено как постоянное */
  persisted: boolean
  /** браузер умеет storage.persist */
  supported: boolean
}

const EMPTY: StorageStatus = { usageBytes: 0, quotaBytes: 0, persisted: false, supported: false }

/** Просим постоянное хранилище. Тихо: отказ — не ошибка, просто данных меньше гарантий. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = navigator.storage
    if (!storage) return false
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return true
    if (typeof storage.persist !== 'function') return false
    return await storage.persist()
  } catch {
    return false
  }
}

export async function storageStatus(): Promise<StorageStatus> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  if (!storage) return EMPTY

  const supported = typeof storage.estimate === 'function'
  if (!supported) return EMPTY

  try {
    const [estimate, persisted] = await Promise.all([
      storage.estimate(),
      typeof storage.persisted === 'function' ? storage.persisted() : Promise.resolve(false),
    ])
    return {
      usageBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? 0,
      persisted: Boolean(persisted),
      supported: true,
    }
  } catch {
    return { ...EMPTY, supported }
  }
}

/** «12,4 МБ» — для подписи в настройках */
export function humanBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 КБ'
  const units = ['Б', 'КБ', 'МБ', 'ГБ']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const rounded =
    value >= 100 || unit === 0 ? Math.round(value) : Math.round(value * 10) / 10
  return `${String(rounded).replace('.', ',')} ${units[unit]}`
}

export interface PhotoUsage {
  count: number
  bytes: number
}

/** Сколько фото чеков лежит в базе и сколько они весят */
export async function photoUsage(): Promise<PhotoUsage> {
  let count = 0
  let bytes = 0
  // Курсор, а не toArray: blob'ы не собираются все сразу в память
  await db.photos.toCollection().each((photo) => {
    count += 1
    bytes += photo.blob?.size ?? 0
  })
  return { count, bytes }
}

export interface CleanupResult {
  /** сколько фото удалено */
  removed: number
  /** сколько байт освободилось */
  freedBytes: number
  /** сколько записей о чеках осталось без фото (не удаляем — это данные о покупках) */
  receiptsKept: number
}

/**
 * Удалить фото чеков старше N месяцев. Сами покупки, чеки и позиции остаются:
 * удаляется только картинка, которая занимает место.
 */
export async function clearOldPhotos(months: number): Promise<CleanupResult> {
  const border = addMonths(todayISO(), -Math.max(0, Math.round(months)))
  const limit = Date.parse(`${border}T00:00:00`)
  const ids: string[] = []
  let freedBytes = 0

  // Курсор: старые blob'ы не тянем в память пачкой
  await db.photos.toCollection().each((photo) => {
    if (photo.createdAt < limit) {
      ids.push(photo.id)
      freedBytes += photo.blob?.size ?? 0
    }
  })

  if (ids.length === 0) {
    return { removed: 0, freedBytes: 0, receiptsKept: await db.receipts.count() }
  }

  const stale = new Set(ids)

  await db.transaction('rw', db.photos, db.receipts, async () => {
    await db.photos.bulkDelete(ids)
    // Ссылка на удалённое фото не должна остаться висячей
    await db.receipts
      .toCollection()
      .modify((receipt) => {
        if (receipt.photoId && stale.has(receipt.photoId)) delete receipt.photoId
      })
  })

  return { removed: ids.length, freedBytes, receiptsKept: await db.receipts.count() }
}
