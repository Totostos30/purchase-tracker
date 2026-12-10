import { db } from '@/db/db'
import {
  MAX_RECEIPT_PHOTOS,
  loadFolderPhoto,
  listPhotoEntries,
  type FolderEntry,
} from '@/features/receipts/photoFolder'
import { makePreviewBlob } from '@/features/receipts/preview'

/**
 * Кэш миниатюр чеков.
 *
 * Живёт в IndexedDB (`db.thumbnails`), поэтому переживает перезапуск: превью
 * в «Из папки» появляются сразу, без декодирования оригиналов. Храним только
 * последние MAX_RECEIPT_PHOTOS (9) чеков; при добавлении нового старые
 * вытесняются.
 */

export { MAX_RECEIPT_PHOTOS }

export const THUMB_MAX_SIZE = 320
export const THUMB_QUALITY = 0.7

export interface ThumbPayload {
  blob: Blob
  width: number
  height: number
}

/** Ключ миниатюры — имя файла в папке */
export function thumbKey(entry: { name: string }): string {
  return entry.name
}

export async function getThumb(key: string): Promise<ThumbPayload | null> {
  const row = await db.thumbnails.get(key)
  if (!row) return null
  return { blob: row.blob, width: row.width, height: row.height }
}

/** Оставить только последние limit миниатюр (по имени файла, как и в сетке) */
export async function pruneThumbs(limit = MAX_RECEIPT_PHOTOS): Promise<void> {
  const count = await db.thumbnails.count()
  if (count <= limit) return
  // Имена архивных чеков — «receipt-2026-12-10-120000.jpg», поэтому
  // лексикографический порядок совпадает с хронологическим
  const newest = await db.thumbnails.orderBy('name').reverse().limit(limit).toArray()
  const keep = new Set(newest.map((row) => row.key))
  const all = await db.thumbnails.toArray()
  const extra = all.filter((row) => !keep.has(row.key))
  if (extra.length > 0) await db.thumbnails.bulkDelete(extra.map((row) => row.key))
}

async function storeThumb(name: string, payload: ThumbPayload): Promise<void> {
  await db.thumbnails.put({
    key: name,
    name,
    blob: payload.blob,
    width: payload.width,
    height: payload.height,
    createdAt: Date.now(),
  })
  await pruneThumbs()
}

/** Один общий запрос на файл: префетч и сетка не делают работу дважды */
const inflight = new Map<string, Promise<ThumbPayload | null>>()

async function generate(entry: FolderEntry): Promise<ThumbPayload | null> {
  try {
    const file = await loadFolderPhoto(entry)
    return await makePreviewBlob(file, { maxSize: THUMB_MAX_SIZE, quality: THUMB_QUALITY })
  } catch {
    return null
  }
}

/** Миниатюра из кэша или новая (с сохранением в кэш) */
export function ensureThumb(entry: FolderEntry): Promise<ThumbPayload | null> {
  const key = thumbKey(entry)
  const running = inflight.get(key)
  if (running) return running

  const task = (async () => {
    const cached = await getThumb(key)
    if (cached) return cached
    const payload = await generate(entry)
    if (payload) await storeThumb(entry.name, payload)
    return payload
  })().finally(() => {
    inflight.delete(key)
  })

  inflight.set(key, task)
  return task
}

/** Сразу после сохранения нового фото: миниатюра в кэш, старые — вон */
export async function cacheThumbForFile(name: string, file: File | Blob): Promise<void> {
  try {
    const existing = await db.thumbnails.get(name)
    if (existing) return
    const payload = await makePreviewBlob(file, { maxSize: THUMB_MAX_SIZE, quality: THUMB_QUALITY })
    await storeThumb(name, payload)
  } catch {
    // не смогли — просто не кэшируем
  }
}

/** Убрать миниатюру файла (например, если фото удалили) */
export async function forgetThumb(name: string): Promise<void> {
  await db.thumbnails.delete(name)
}

export async function clearThumbs(): Promise<void> {
  await db.thumbnails.clear()
  inflight.clear()
}

let warm: Promise<void> | null = null

/**
 * Прогрев превью: читает список последних чеков (без байтов) и генерирует
 * недостающие миниатюры по две за раз. Вызывается через 0,5 с после открытия
 * формы покупки, чтобы к моменту «Скан чека» сетка открывалась мгновенно.
 */
export function warmReceiptThumbs(): Promise<void> {
  if (warm) return warm
  warm = (async () => {
    const entries = await listPhotoEntries(MAX_RECEIPT_PHOTOS)
    if (entries.length === 0) return

    // По две одновременно: декодирование не должно отбирать кадры у интерфейса
    for (let index = 0; index < entries.length; index += 2) {
      await Promise.all(entries.slice(index, index + 2).map((entry) => ensureThumb(entry)))
    }
    await pruneThumbs()
  })().finally(() => {
    warm = null
  })
  return warm
}
