/**
 * Подготовка фото чека.
 *
 * Проблема: чек часто занимает 40–60% кадра (стол, рука, фон), и при сжатии
 * «по всему кадру» на символ остаётся в 2 раза меньше пикселей, чем могло бы.
 * Поэтому сначала находим область чека по контрасту с фоном, обрезаем —
 * и только потом масштабируем и кодируем. Для мелкого текста это решающе.
 */

export interface PreparedImage {
  /** компактная версия для превью и хранения в IndexedDB */
  photo: Blob
  /** версия для QR и OCR: та же область, но крупнее (до 2000 px) */
  recognition: Blob
  width: number
  height: number
  /** чек обрезали по контрасту с фоном */
  cropped: boolean
}

/** Длинная сторона для хранения: компактно, но читаемо при просмотре */
const PHOTO_SIDE = 1600
/** Длинная сторона для распознавания: из замеров Tesseract (docs/OCR_RESEARCH.md) */
const RECOGNITION_SIDE = 2000
/** Сторона уменьшенной копии для анализа контраста */
const ANALYSIS_SIDE = 900
const JPEG_QUALITY = 0.85

export async function prepareImage(file: Blob, maxSide = PHOTO_SIDE): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const photo = await encode(bitmap, maxSide, null, false)
  const recognition = await encode(bitmap, maxSide, null, false)
  bitmap.close?.()
  return { ...photo, photo: photo.blob, recognition: recognition.blob }
}

/**
 * Основной путь для чеков: обрезать область чека → сжать.
 * Храним компактно (1600), распознаём на крупной копии (2000) — качество текста
 * не оплачивается размером базы.
 */
export async function prepareReceipt(file: Blob): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })

  const box = detectContentBox(bitmap)
  const photo = await encode(bitmap, PHOTO_SIDE, box, false)
  const recognition = await encode(bitmap, RECOGNITION_SIDE, box, true)
  bitmap.close?.()

  return { ...photo, photo: photo.blob, recognition: recognition.blob }
}

async function encode(
  bitmap: ImageBitmap,
  maxSide: number,
  crop: { x: number; y: number; w: number; h: number } | null,
  allowUpscale: boolean,
): Promise<{ blob: Blob; width: number; height: number; cropped: boolean }> {
  const sx = crop ? crop.x : 0
  const sy = crop ? crop.y : 0
  const sw = crop ? crop.w : bitmap.width
  const sh = crop ? crop.h : bitmap.height

  const natural = maxSide / Math.max(sw, sh)
  // без апскейла для хранения; для распознавания допускаем до 2× — это помогает Tesseract
  const ratio = allowUpscale ? Math.min(2, natural) : Math.min(1, natural)
  const width = Math.max(1, Math.round(sw * ratio))
  const height = Math.max(1, Math.round(sh * ratio))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas недоступен')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY),
  )
  if (!blob) throw new Error('Не удалось сжать изображение')

  return { blob, width, height, cropped: Boolean(crop) }
}

/**
 * Ищем прямоугольник чека: фон берём по рамке кадра, «содержимым» считаем всё,
 * что заметно отличается от него по яркости. Работает и для светлого чека на
 * тёмном столе, и наоборот. Если контраста нет — возвращаем null (без обрезки).
 */
function detectContentBox(bitmap: ImageBitmap): { x: number; y: number; w: number; h: number } | null {
  const k = Math.min(1, ANALYSIS_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(32, Math.round(bitmap.width * k))
  const h = Math.max(32, Math.round(bitmap.height * k))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(bitmap, 0, 0, w, h)

  let data: Uint8ClampedArray
  try {
    data = ctx.getImageData(0, 0, w, h).data
  } catch {
    return null
  }

  const gray = new Uint8Array(w * h)
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = (data[i]! * 0.299 + data[i + 1]! * 0.587 + data[i + 2]! * 0.114) | 0
  }

  // фон — рамка в 6% по краям
  const bw = Math.max(2, Math.round(w * 0.06))
  const bh = Math.max(2, Math.round(h * 0.06))
  let sum = 0
  let sumSq = 0
  let count = 0
  const addPixel = (x: number, y: number) => {
    const v = gray[y * w + x]!
    sum += v
    sumSq += v * v
    count++
  }
  for (let y = 0; y < h; y++) {
    const edgeRow = y < bh || y >= h - bh
    for (let x = 0; x < w; x++) {
      if (edgeRow || x < bw || x >= w - bw) addPixel(x, y)
    }
  }
  if (count === 0) return null
  const mean = sum / count
  const variance = Math.max(0, sumSq / count - mean * mean)
  const std = Math.sqrt(variance)
  const threshold = Math.max(14, std * 2.2)

  const rows = new Uint32Array(h)
  const cols = new Uint32Array(w)
  let content = 0
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w
    for (let x = 0; x < w; x++) {
      if (Math.abs(gray[rowOffset + x]! - mean) > threshold) {
        rows[y]!++
        cols[x]!++
        content++
      }
    }
  }

  // если «содержимое» — это почти весь кадр, обрезать нечего
  const total = w * h
  if (content < total * 0.05 || content > total * 0.97) return null

  const pick = (profile: Uint32Array, size: number) => {
    const min = Math.max(2, Math.round(size * 0.02))
    let first = -1
    let last = -1
    for (let i = 0; i < profile.length; i++) {
      if (profile[i]! >= min) {
        if (first === -1) first = i
        last = i
      }
    }
    return first === -1 ? null : { first, last }
  }

  const rowSpan = pick(rows, w)
  const colSpan = pick(cols, h)
  if (!rowSpan || !colSpan) return null

  const isContent = (x: number, y: number): boolean =>
    Math.abs(gray[y * w + x]! - mean) > threshold

  /** Доля «содержимого» вдоль края рамки: если край шумный, резать нельзя */
  const edgeDensity = (box: { x0: number; y0: number; x1: number; y1: number }, side: 'top' | 'bottom' | 'left' | 'right', band: number) => {
    let hits = 0
    let total = 0
    if (side === 'top' || side === 'bottom') {
      const y = side === 'top' ? box.y0 : box.y1
      for (let dy = 0; dy < band && (side === 'top' ? y + dy <= box.y1 : y - dy >= box.y0); dy++) {
        const yy = side === 'top' ? y + dy : y - dy
        for (let x = box.x0; x <= box.x1; x++) {
          if (isContent(x, yy)) hits++
          total++
        }
      }
    } else {
      const x = side === 'left' ? box.x0 : box.x1
      for (let dx = 0; dx < band && (side === 'left' ? x + dx <= box.x1 : x - dx >= box.x0); dx++) {
        const xx = side === 'left' ? x + dx : x - dx
        for (let y = box.y0; y <= box.y1; y++) {
          if (isContent(xx, y)) hits++
          total++
        }
      }
    }
    return total === 0 ? 1 : hits / total
  }

  const margin = Math.round(Math.max(w, h) * 0.02)
  let box = {
    x0: Math.max(0, colSpan.first - margin),
    y0: Math.max(0, rowSpan.first - margin),
    x1: Math.min(w - 1, colSpan.last + margin),
    y1: Math.min(h - 1, rowSpan.last + margin),
  }

  // «Доращиваем» рамку, пока её край задевает содержимое: режем только по чистому фону
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.02))
  for (let attempt = 0; attempt < 2; attempt++) {
    const grow = Math.max(4, Math.round(Math.max(w, h) * 0.06))
    const sides: ('top' | 'bottom' | 'left' | 'right')[] = ['top', 'bottom', 'left', 'right']
    const noisy = sides.filter((side) => edgeDensity(box, side, band) > 0.04)
    if (noisy.length === 0) break
    for (const side of noisy) {
      if (side === 'top') box.y0 = Math.max(0, box.y0 - grow)
      if (side === 'bottom') box.y1 = Math.min(h - 1, box.y1 + grow)
      if (side === 'left') box.x0 = Math.max(0, box.x0 - grow)
      if (side === 'right') box.x1 = Math.min(w - 1, box.x1 + grow)
    }
  }

  const boxW = box.x1 - box.x0 + 1
  const boxH = box.y1 - box.y0 + 1
  if (boxW < w * 0.2 || boxH < h * 0.2) return null

  // если рамка всё ещё задевает содержимое по краю кадра — обрезать нечего
  const stillNoisy = (['top', 'bottom', 'left', 'right'] as const).some(
    (side) => edgeDensity(box, side, band) > 0.06,
  )
  if (stillNoisy) return null

  // режем, только если это заметно уменьшает кадр (иначе смысла нет)
  if ((boxW * boxH) / total > 0.8) return null

  // переводим в координаты исходного изображения
  const inv = 1 / k
  return {
    x: Math.round(box.x0 * inv),
    y: Math.round(box.y0 * inv),
    w: Math.round(boxW * inv),
    h: Math.round(boxH * inv),
  }
}

/** Черновик превью для экрана сканирования */
export async function blobToObjectUrl(blob: Blob): Promise<string> {
  return URL.createObjectURL(blob)
}
