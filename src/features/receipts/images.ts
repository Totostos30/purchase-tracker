/** Сжимаем фото чека: 1600px по длинной стороне и JPEG ~0.82 — читаемо и не раздувает базу */

export interface PreparedImage {
  blob: Blob
  width: number
  height: number
}

export async function prepareImage(file: Blob, maxSide = 1600): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas недоступен')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82),
  )
  if (!blob) throw new Error('Не удалось сжать изображение')
  return { blob, width, height }
}

/** Черновик превью для экрана сканирования */
export async function blobToObjectUrl(blob: Blob): Promise<string> {
  return URL.createObjectURL(blob)
}
