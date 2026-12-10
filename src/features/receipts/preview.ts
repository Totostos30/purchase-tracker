/**
 * Превью фото чека: маленькая копия вместо оригинала.
 *
 * Оригинал (12 МП, 3–8 МБ) нужен только распознаванию и архиву. Для сетки
 * «Из папки» и показа выбранного снимка хватает уменьшенной копии: декодирование
 * и отрисовка в разы быстрее, а на экране разницы не видно.
 */

export interface PreviewOptions {
  /** длинная сторона в пикселях */
  maxSize?: number
  quality?: number
}

/** Уменьшенный object-URL. При любой ошибке — URL оригинала (лучше, чем ничего). */
export async function makePreviewUrl(blob: Blob, options: PreviewOptions = {}): Promise<string> {
  const maxSize = options.maxSize ?? 360
  const quality = options.quality ?? 0.72

  try {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Нет canvas 2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()

    const resized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!resized) throw new Error('Не удалось сжать превью')
    return URL.createObjectURL(resized)
  } catch {
    return URL.createObjectURL(blob)
  }
}

/** Освободить превью, если это наш blob-URL (внешние URL не трогаем) */
export function releasePreview(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
}
