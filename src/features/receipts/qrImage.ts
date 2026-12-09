import jsQR from 'jsqr'
import { parseFnsQr, type QrReceipt } from '@/features/receipts/qr'

/** Максимальная сторона картинки для декодирования: больше не нужно и медленнее */
const MAX_SIDE = 1200

/**
 * Распознаёт QR-код на фотографии или скриншоте.
 *
 * Так работает и на телефоне, и в APK: картинка с камеры или галереи
 * декодируется локально через jsQR — без сервера и без доступа к ФНС.
 */
export async function decodeQrFromImage(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return null

  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(bitmap, 0, 0, width, height)

    const image = context.getImageData(0, 0, width, height)

    /* Сначала пробуем встроенный декодер, если он есть (Android WebView 88+) */
    const Detector = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: ImageData) => Promise<{ rawValue: string }[]> } }).BarcodeDetector
    if (Detector) {
      try {
        const detector = new Detector({ formats: ['qr_code'] })
        const codes = await detector.detect(image)
        if (codes[0]?.rawValue) return codes[0].rawValue
      } catch {
        // формат не поддержан — идём в jsQR
      }
    }

    const result = jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })
    return result?.data ?? null
  } finally {
    bitmap.close?.()
  }
}

export interface QrScanResult {
  /** исходная строка QR */
  raw: string
  /** разобранный чек или null, если это не чек ФНС */
  receipt: QrReceipt | null
}

export async function scanQrImage(file: Blob): Promise<QrScanResult | null> {
  const raw = await decodeQrFromImage(file)
  if (!raw) return null
  return { raw, receipt: parseFnsQr(raw) }
}
