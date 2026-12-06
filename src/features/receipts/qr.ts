/** Фискальные данные из QR-кода чека (формат приказа ФНС) */
export interface Fiscal {
  fn: string
  fd: string
  fp: string
  kind?: string
}

export interface FiscalQr {
  date?: string
  totalCents?: number
  fiscal: Fiscal
}

/**
 * QR на чеке выглядит так:
 * t=20240721T1752&s=1165.08&fn=7282440500175219&i=153269&fp=2250915181&n=1
 * URLSearchParams понимает такую строку и без «?».
 */
export function parseFiscalQr(raw: string): FiscalQr | null {
  if (!/fn=/i.test(raw)) return null
  let params: URLSearchParams
  try {
    // QR иногда декодируется с пробелами вокруг пар — чистим перед разбором
    const cleaned = raw
      .trim()
      .split('&')
      .map((part) => part.trim())
      .join('&')
    params = new URLSearchParams(cleaned)
  } catch {
    return null
  }

  const fn = params.get('fn')?.replace(/\D/g, '') ?? ''
  const fd = params.get('i')?.replace(/\D/g, '') ?? ''
  const fp = params.get('fp')?.replace(/\D/g, '') ?? ''
  if (fn.length !== 16 || !fd || !fp) return null

  const result: FiscalQr = { fiscal: { fn, fd, fp } }
  const kind = params.get('n')
  if (kind) result.fiscal.kind = kind

  const t = params.get('t')
  if (t && /^\d{8}T\d{4}$/.test(t)) {
    result.date = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`
  }

  const s = params.get('s')
  if (s) {
    const value = Number.parseFloat(s.replace(',', '.'))
    if (Number.isFinite(value)) result.totalCents = Math.round(value * 100)
  }

  return result
}

/**
 * Ищем QR: сначала нативный BarcodeDetector (Android WebView, быстро),
 * затем zxing-wasm (работает и в iOS, и на мятых фото).
 */
let wasmPrepared = false

/** wasm лежит в public/wasm — без сети и без CDN (важно для офлайна) */
async function prepareWasm(): Promise<void> {
  if (wasmPrepared) return
  const { prepareZXingModule } = await import('zxing-wasm/reader')
  const url = new URL('wasm/zxing_reader.wasm', document.baseURI).href
  await prepareZXingModule({
    overrides: {
      locateFile: (path: string) => (path.endsWith('.wasm') ? url : path),
    },
  })
  wasmPrepared = true
}

export async function decodeQrFromImage(blob: Blob): Promise<string | null> {
  const native = await decodeNative(blob)
  if (native) return native

  try {
    await prepareWasm()
    const { readBarcodes } = await import('zxing-wasm/reader')
    const results = await readBarcodes(blob, {
      formats: ['QRCode'],
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      maxNumberOfSymbols: 1,
    })
    const found = results.find((r) => r.isValid && r.text)
    return found?.text ?? null
  } catch {
    return null
  }
}

async function decodeNative(blob: Blob): Promise<string | null> {
  const w = window as unknown as { BarcodeDetector?: unknown }
  if (!w.BarcodeDetector) return null
  try {
    const Detector = w.BarcodeDetector as new (opts: { formats: string[] }) => {
      detect: (source: ImageBitmap) => Promise<{ rawValue?: string }[]>
    }
    const detector = new Detector({ formats: ['qr_code'] })
    const bitmap = await createImageBitmap(blob)
    const found = await detector.detect(bitmap)
    bitmap.close?.()
    return found[0]?.rawValue ?? null
  } catch {
    return null
  }
}
