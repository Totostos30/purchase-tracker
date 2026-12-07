/**
 * Подготовка фото чека.
 *
 * Проблема: чек часто занимает 40–60% кадра (стол, рука, фон), и при сжатии
 * «по всему кадру» на символ остаётся в 2 раза меньше пикселей, чем могло бы.
 * Поэтому сначала находим область чека по контрасту с фоном, обрезаем —
 * и только потом масштабируем и кодируем.
 *
 * Дополнительно выравниваем наклон (deskew): по замерам из docs/OCR_RESEARCH.md
 * Распознавание терпит ±2°, дальше качество падает: deskew заметно повышал точность.
 */

export interface PreparedImage {
  /** компактная версия для превью и хранения в IndexedDB */
  photo: Blob
  /** версия для OCR: та же область, но крупнее (до 2000 px) */
  recognition: Blob
  width: number
  height: number
  /** чек обрезали по контрасту с фоном */
  cropped: boolean
  /** насколько был повёрнут текст, градусы (0 — ровно) */
  skew: number
}

export interface PrepareOptions {
  /** выравнивать наклон (по умолчанию да) */
  deskew?: boolean
}

/** Длинная сторона для хранения: компактно, но читаемо при просмотре */
const PHOTO_SIDE = 1600
/** Длинная сторона для распознавания: из замеров Tesseract (docs/OCR_RESEARCH.md) */
const RECOGNITION_SIDE = 2000
/** Сторона уменьшенной копии для анализа контраста и наклона */
const ANALYSIS_SIDE = 900
/** Границы порога «содержимое»: снизу шум фона, сверху — реалистичный контраст чека */
const THRESHOLD_MIN = 14
const THRESHOLD_MAX = 64
const JPEG_QUALITY = 0.85

export async function prepareImage(file: Blob, maxSide = PHOTO_SIDE): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const photo = await encode(bitmap, maxSide, null, false, 0)
  const recognition = await encode(bitmap, maxSide, null, false, 0)
  bitmap.close?.()
  return { ...photo, photo: photo.blob, recognition: recognition.blob, skew: 0 }
}

/**
 * Основной путь для чеков: обрезать область чека, выровнять наклон → сжать.
 * Храним компактно (1600), распознаём на крупной копии (2000) — качество текста
 * не оплачивается размером базы.
 */
export async function prepareReceipt(file: Blob, options: PrepareOptions = {}): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none' })
  const { box, skew } = analyzeBitmap(bitmap, options)

  const angle = Math.abs(skew) >= 0.7 ? skew : 0
  const photo = await encode(bitmap, PHOTO_SIDE, box, false, 0)
  const recognition = await encode(bitmap, RECOGNITION_SIDE, box, true, angle)
  bitmap.close?.()

  return { ...photo, photo: photo.blob, recognition: recognition.blob, skew }
}

/** Что система поняла про кадр — для отладки и объяснения обработки */
export interface PhotoInspection {
  width: number
  height: number
  /** уменьшенная копия для анализа */
  analysisWidth: number
  analysisHeight: number
  /** найденная область чека в координатах исходника */
  box: { x: number; y: number; w: number; h: number } | null
  /** средняя яркость фона (рамка кадра) */
  mean: number
  /** порог «это содержимое» */
  threshold: number
  skew: number
  cropped: boolean
}

function analyzeBitmap(
  bitmap: ImageBitmap,
  options: PrepareOptions = {},
): { box: { x: number; y: number; w: number; h: number } | null; skew: number; scene: Scene | null } {
  const scene = analyzeScene(bitmap)
  // Сначала проекции по Otsu (как в сканерах), затем — резервный метод по контрасту с рамкой
  const box = scene ? (detectPaperBox(scene) ?? detectByBackgroundContrast(scene)) : null
  const skew = options.deskew !== false && scene ? estimateSkew(scene, box) : 0
  return { box, skew, scene }
}

export async function inspectPhoto(file: Blob): Promise<PhotoInspection> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none' })
  const { box, skew, scene } = analyzeBitmap(bitmap)
  const result: PhotoInspection = {
    width: bitmap.width,
    height: bitmap.height,
    analysisWidth: scene?.w ?? 0,
    analysisHeight: scene?.h ?? 0,
    box,
    mean: scene ? Math.round(scene.mean) : 0,
    threshold: scene ? Math.round(scene.threshold) : 0,
    skew,
    cropped: Boolean(box),
  }
  bitmap.close?.()
  return result
}

interface Scene {
  gray: Uint8Array
  w: number
  h: number
  /** во сколько раз уменьшили исходник */
  k: number
  mean: number
  threshold: number
}

/** Уменьшенная копия кадра в оттенках серого + статистика фона по рамке */
function analyzeScene(bitmap: ImageBitmap): Scene | null {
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

  // фон — рамка в 6% по краям кадра
  const bw = Math.max(2, Math.round(w * 0.06))
  const bh = Math.max(2, Math.round(h * 0.06))
  let sum = 0
  let sumSq = 0
  let count = 0
  for (let y = 0; y < h; y++) {
    const edgeRow = y < bh || y >= h - bh
    for (let x = 0; x < w; x++) {
      if (!edgeRow && x >= bw && x < w - bw) continue
      const v = gray[y * w + x]!
      sum += v
      sumSq += v * v
      count++
    }
  }
  if (count === 0) return null
  const mean = sum / count
  const std = Math.sqrt(Math.max(0, sumSq / count - mean * mean))

  /*
   * Порог «это содержимое». Снизу ограничен шумом, сверху — потолком: на пёстром
   * фоне (дерево, ткань, блики) std доходит до 50–60 и 2.2σ превосходит контраст
   * самого чека — тогда обрезка молча не срабатывает. Потолок держим ниже
   * типичного контраста бумаги и печати.
   */
  const threshold = Math.min(THRESHOLD_MAX, Math.max(THRESHOLD_MIN, std * 2.2))

  return { gray, w, h, k, mean, threshold }
}

/**
 * Otsu-порог для «бумага / фон». Классический шаг сканеров документов:
 * бумага занимает отдельный яркостный класс, и порог между классами устойчив
 * даже на пёстром фоне, где сравнение со средней яркостью не работает.
 */
function otsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) {
    const value = gray[i]!
    hist[value] = (hist[value] ?? 0) + 1
  }

  const total = gray.length
  let sumAll = 0
  for (let v = 0; v < 256; v++) sumAll += v * hist[v]!

  let sumB = 0
  let weightB = 0
  let best = 0
  let bestVariance = -1

  for (let v = 0; v < 256; v++) {
    weightB += hist[v]!
    if (weightB === 0) continue
    const weightF = total - weightB
    if (weightF === 0) break
    sumB += v * hist[v]!
    const meanB = sumB / weightB
    const meanF = (sumAll - sumB) / weightF
    const between = weightB * weightF * (meanB - meanF) * (meanB - meanF)
    if (between > bestVariance) {
      bestVariance = between
      best = v
    }
  }

  return best
}

/**
 * Рамка бумаги по проекциям — так делают сканеры: берём класс «бумага» по Otsu
 * и смотрим, где по строкам и столбцам его становится много. Работает, даже если
 * чек упирается в края кадра: тогда обрезаем хотя бы лишний фон сверху/сбоку.
 */
function detectPaperBox(scene: Scene): { x: number; y: number; w: number; h: number } | null {
  const { gray, w, h } = scene
  const threshold = otsuThreshold(gray)

  let bright = 0
  for (let i = 0; i < gray.length; i++) if (gray[i]! > threshold) bright++
  const brightShare = bright / gray.length

  // Если классы разделились плохо (почти всё одинаково) — Otsu не помощник
  if (brightShare < 0.08 || brightShare > 0.97) return null

  // Бумага — более яркий класс (чек светлее стола в подавляющем большинстве случаев)
  const isPaper = (index: number) => gray[index]! > threshold

  const rowFill = new Float32Array(h)
  const colFill = new Float32Array(w)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isPaper(y * w + x)) continue
      rowFill[y]!++
      colFill[x]!++
    }
  }
  for (let y = 0; y < h; y++) rowFill[y]! /= w
  for (let x = 0; x < w; x++) colFill[x]! /= h

  /** Самый длинный участок, где заполнение выше порога; допускаем короткие провалы */
  const longestRun = (profile: Float32Array, minimum: number, gap = 3): { from: number; to: number } | null => {
    let bestRun: { from: number; to: number } | null = null
    let from = -1
    let last = -1
    for (let i = 0; i < profile.length; i++) {
      if (profile[i]! >= minimum) {
        if (from === -1) from = i
        last = i
      } else if (from !== -1 && i - last > gap) {
        if (!bestRun || last - from > bestRun.to - bestRun.from) bestRun = { from, to: last }
        from = -1
      }
    }
    if (from !== -1 && (!bestRun || last - from > bestRun.to - bestRun.from)) bestRun = { from, to: last }
    return bestRun
  }

  const rows = longestRun(rowFill, 0.35)
  const cols = longestRun(colFill, 0.3)
  if (!rows || !cols) return null

  const margin = Math.round(Math.max(w, h) * 0.015)
  const x0 = Math.max(0, cols.from - margin)
  const y0 = Math.max(0, rows.from - margin)
  const x1 = Math.min(w - 1, cols.to + margin)
  const y1 = Math.min(h - 1, rows.to + margin)

  const boxW = x1 - x0 + 1
  const boxH = y1 - y0 + 1
  const share = (boxW * boxH) / (w * h)

  if (boxW < w * 0.15 || boxH < h * 0.15) return null
  if (share > 0.98) return null
  // Меньше 6% экономии — резать нечего, только рискуем отрезать текст
  if (share > 0.94) return null

  const inv = 1 / scene.k
  return {
    x: Math.round(x0 * inv),
    y: Math.round(y0 * inv),
    w: Math.round(boxW * inv),
    h: Math.round(boxH * inv),
  }
}

/**
 * Ищем прямоугольник чека: фон известен по рамке кадра, «содержимым» считаем всё,
 * что заметно отличается от него по яркости. Работает и для светлого чека на
 * тёмном столе, и наоборот. Если контраста нет — возвращаем null (без обрезки).
 */
function detectByBackgroundContrast(scene: Scene): { x: number; y: number; w: number; h: number } | null {
  const { gray, w, h, mean, threshold } = scene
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
  const edgeDensity = (
    box: { x0: number; y0: number; x1: number; y1: number },
    side: 'top' | 'bottom' | 'left' | 'right',
    band: number,
  ) => {
    let hits = 0
    let total = 0
    if (side === 'top' || side === 'bottom') {
      const y = side === 'top' ? box.y0 : box.y1
      for (let dy = 0; dy < band; dy++) {
        const yy = side === 'top' ? y + dy : y - dy
        if (yy < box.y0 || yy > box.y1) break
        for (let x = box.x0; x <= box.x1; x++) {
          if (isContent(x, yy)) hits++
          total++
        }
      }
    } else {
      const x = side === 'left' ? box.x0 : box.x1
      for (let dx = 0; dx < band; dx++) {
        const xx = side === 'left' ? x + dx : x - dx
        if (xx < box.x0 || xx > box.x1) break
        for (let y = box.y0; y <= box.y1; y++) {
          if (isContent(xx, y)) hits++
          total++
        }
      }
    }
    return total === 0 ? 1 : hits / total
  }

  const margin = Math.round(Math.max(w, h) * 0.02)
  const box = {
    x0: Math.max(0, colSpan.first - margin),
    y0: Math.max(0, rowSpan.first - margin),
    x1: Math.min(w - 1, colSpan.last + margin),
    y1: Math.min(h - 1, rowSpan.last + margin),
  }

  // «Доращиваем» рамку, пока её край задевает содержимое: режем только по чистому фону
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.02))
  for (let attempt = 0; attempt < 2; attempt++) {
    const grow = Math.max(4, Math.round(Math.max(w, h) * 0.06))
    const noisy = (['top', 'bottom', 'left', 'right'] as const).filter(
      (side) => edgeDensity(box, side, band) > 0.04,
    )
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

  const stillNoisy = (['top', 'bottom', 'left', 'right'] as const).some(
    (side) => edgeDensity(box, side, band) > 0.06,
  )
  if (stillNoisy) return null

  // режем, только если это заметно уменьшает кадр (иначе смысла нет)
  if ((boxW * boxH) / total > 0.8) return null

  const inv = 1 / scene.k
  return {
    x: Math.round(box.x0 * inv),
    y: Math.round(box.y0 * inv),
    w: Math.round(boxW * inv),
    h: Math.round(boxH * inv),
  }
}

/**
 * Оценка наклона текста: ищем угол, при котором строки текста дают самый
 * «резкий» профиль (максимум суммы квадратов по строкам). Сдвиг по X — дешёвая
 * аппроксимация поворота для малых углов.
 */
function estimateSkew(scene: Scene, box: { x: number; y: number; w: number; h: number } | null): number {
  const { gray, w, h, mean, threshold } = scene
  const x0 = box ? Math.max(0, Math.round(box.x * scene.k)) : 0
  const y0 = box ? Math.max(0, Math.round(box.y * scene.k)) : 0
  const x1 = box ? Math.min(w - 1, Math.round((box.x + box.w) * scene.k)) : w - 1
  const y1 = box ? Math.min(h - 1, Math.round((box.y + box.h) * scene.k)) : h - 1

  const points: { x: number; y: number }[] = []
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (Math.abs(gray[y * w + x]! - mean) > threshold) points.push({ x, y })
    }
  }
  // для оценки достаточно ~40 тысяч «чернильных» точек
  const stride = Math.max(1, Math.floor(points.length / 40_000))
  const sample = stride > 1 ? points.filter((_, i) => i % stride === 0) : points
  if (sample.length < 50) return 0

  const height = y1 - y0 + 1
  let bestAngle = 0
  let bestScore = -1

  for (let angle = -6; angle <= 6.0001; angle += 0.5) {
    const tan = Math.tan((angle * Math.PI) / 180)
    const rows = new Uint32Array(height)
    for (const point of sample) {
      const shifted = Math.round(point.y - y0 - (point.x - x0) * tan)
      if (shifted >= 0 && shifted < height) rows[shifted]!++
    }
    let score = 0
    for (let i = 0; i < rows.length; i++) score += rows[i]! * rows[i]!
    if (score > bestScore) {
      bestScore = score
      bestAngle = angle
    }
  }

  return Math.round(bestAngle * 10) / 10
}

async function encode(
  bitmap: ImageBitmap,
  maxSide: number,
  crop: { x: number; y: number; w: number; h: number } | null,
  allowUpscale: boolean,
  angle: number,
): Promise<{ blob: Blob; width: number; height: number; cropped: boolean }> {
  const sx = crop ? crop.x : 0
  const sy = crop ? crop.y : 0
  const sw = crop ? crop.w : bitmap.width
  const sh = crop ? crop.h : bitmap.height

  const natural = maxSide / Math.max(sw, sh)
  // без апскейла для хранения; для распознавания допускаем до 2× — мелкий текст читается лучше
  const ratio = allowUpscale ? Math.min(2, natural) : Math.min(1, natural)

  const rotated = Math.abs(angle) >= 0.5
  const radians = (angle * Math.PI) / 180
  const cos = Math.abs(Math.cos(radians))
  const sin = Math.abs(Math.sin(radians))

  const outW = rotated ? sw * cos + sh * sin : sw
  const outH = rotated ? sw * sin + sh * cos : sh
  const width = Math.max(1, Math.round(outW * ratio))
  const height = Math.max(1, Math.round(outH * ratio))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas недоступен')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  if (rotated) {
    // белый фон: чёрное на белом распознаётся лучше, чем на прозрачном
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.translate(width / 2, height / 2)
    // наклон измерен как «текст опускается вправо на angle», значит крутим в минус
    ctx.rotate((-angle * Math.PI) / 180)
    ctx.drawImage(bitmap, sx, sy, sw, sh, (-sw * ratio) / 2, (-sh * ratio) / 2, sw * ratio, sh * ratio)
  } else {
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height)
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY),
  )
  if (!blob) throw new Error('Не удалось сжать изображение')

  return { blob, width, height, cropped: Boolean(crop) }
}

/** Черновик превью для экрана сканирования */
export async function blobToObjectUrl(blob: Blob): Promise<string> {
  return URL.createObjectURL(blob)
}
