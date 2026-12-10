/**
 * Превью фото чека: маленькая копия вместо оригинала.
 *
 * Оригинал (12 МП, 3–8 МБ) нужен только распознаванию и архиву. Для сетки
 * «Из папки» и показа выбранного снимка хватает уменьшенной копии.
 *
 * Главное: размеры берём из заголовка файла (JPEG/PNG/WebP) и просим декодер
 * `createImageBitmap` уменьшить сразу при декодировании — без полноразмерного
 * промежуточного битмапа.
 */

export interface PreviewOptions {
  /** длинная сторона в пикселях */
  maxSize?: number
  quality?: number
}

export interface PreviewBitmap {
  blob: Blob
  width: number
  height: number
}

interface ImageSize {
  width: number
  height: number
}

/** Размеры из заголовка файла — без полного декодирования картинки */
export function imageSizeFromHeader(bytes: Uint8Array): ImageSize | null {
  // JPEG: идём по маркерам до SOF
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let index = 2
    while (index + 9 < bytes.length) {
      if (bytes[index] !== 0xff) {
        index += 1
        continue
      }
      const marker = bytes[index + 1]!
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        index += 2
        continue
      }
      const length = ((bytes[index + 2] ?? 0) << 8) | (bytes[index + 3] ?? 0)
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isSof) {
        const height = ((bytes[index + 5] ?? 0) << 8) | (bytes[index + 6] ?? 0)
        const width = ((bytes[index + 7] ?? 0) << 8) | (bytes[index + 8] ?? 0)
        return width > 0 && height > 0 ? { width, height } : null
      }
      if (length < 2) return null
      index += 2 + length
    }
    return null
  }

  // PNG: сигнатура + IHDR
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes.length >= 24
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const width = view.getUint32(16)
    const height = view.getUint32(20)
    return width > 0 && height > 0 ? { width, height } : null
  }

  // WebP: RIFF....WEBP + VP8/VP8L/VP8X
  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    const chunk = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (chunk === 'VP8X') {
      const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16))
      const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16))
      return { width, height }
    }
    if (chunk === 'VP8 ') {
      const width = view.getUint16(26, true) & 0x3fff
      const height = view.getUint16(28, true) & 0x3fff
      return width > 0 && height > 0 ? { width, height } : null
    }
    if (chunk === 'VP8L') {
      const b0 = bytes[21] ?? 0
      const b1 = bytes[22] ?? 0
      const b2 = bytes[23] ?? 0
      const b3 = bytes[24] ?? 0
      const width = 1 + (((b1 & 0x3f) << 8) | b0)
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
      return { width, height }
    }
  }

  return null
}

async function readHeader(blob: Blob): Promise<Uint8Array> {
  const head = blob.slice(0, Math.min(blob.size, 128 * 1024))
  return new Uint8Array(await head.arrayBuffer())
}

async function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  if (!blob) throw new Error('Не удалось сжать превью')
  return blob
}

/**
 * Уменьшенный JPEG. Сначала пробуем декодировать сразу в нужный размер,
 * и только если браузер не умеет — декодируем целиком и рисуем в canvas.
 */
export async function makePreviewBlob(blob: Blob, options: PreviewOptions = {}): Promise<PreviewBitmap> {
  const maxSize = options.maxSize ?? 360
  const quality = options.quality ?? 0.72

  let size: ImageSize | null = null
  try {
    size = imageSizeFromHeader(await readHeader(blob))
  } catch {
    size = null
  }

  let bitmap: ImageBitmap | null = null

  if (size) {
    const scale = Math.min(1, maxSize / Math.max(size.width, size.height))
    const width = Math.max(1, Math.round(size.width * scale))
    const height = Math.max(1, Math.round(size.height * scale))
    try {
      bitmap = await createImageBitmap(blob, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'medium',
      })
    } catch {
      bitmap = null
    }
  }

  if (!bitmap) {
    const full = await createImageBitmap(blob)
    const scale = Math.min(1, maxSize / Math.max(full.width, full.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(full.width * scale))
    canvas.height = Math.max(1, Math.round(full.height * scale))
    const context = canvas.getContext('2d')
    if (!context) {
      full.close()
      throw new Error('Нет canvas 2d')
    }
    context.imageSmoothingQuality = 'high'
    context.drawImage(full, 0, 0, canvas.width, canvas.height)
    full.close()
    return { blob: await canvasToJpeg(canvas, quality), width: canvas.width, height: canvas.height }
  }

  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('Нет canvas 2d')
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return { blob: await canvasToJpeg(canvas, quality), width: canvas.width, height: canvas.height }
}

/** Уменьшенный object-URL. При любой ошибке — URL оригинала (лучше, чем ничего). */
export async function makePreviewUrl(blob: Blob, options: PreviewOptions = {}): Promise<string> {
  try {
    const preview = await makePreviewBlob(blob, options)
    return URL.createObjectURL(preview.blob)
  } catch {
    return URL.createObjectURL(blob)
  }
}

/** Освободить превью, если это наш blob-URL (внешние URL не трогаем) */
export function releasePreview(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
}
