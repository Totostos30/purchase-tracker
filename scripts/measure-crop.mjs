/**
 * Замер эффекта обрезки чека и разделения «фото / распознавание».
 * Сравниваем:
 *   было  — сжатие всего кадра до 1600 (старый путь);
 *   стало — обрезка области чека, хранение 1600, распознавание 2000.
 *
 * Запуск: node scripts/measure-crop.mjs [--no-tesseract]
 */
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const base = process.env.URL ?? 'http://127.0.0.1:5179'
const withTesseract = !process.argv.includes('--no-tesseract')

const SAMPLES = [
  { file: 'samples/receipts/paterochka-2-pikabu.jpg', expected: 1165.08 },
  { file: 'samples/receipts/paterochka-3-fixogram.jpg', expected: 247.96 },
  { file: 'samples/receipts/paterochka-4-irecommend.jpg', expected: null },
  { file: 'samples/receipts/magnit-1-kassopttorg.jpg', expected: 623.15 },
  { file: 'samples/receipts/magnit-2-pikabu.jpg', expected: null },
  { file: 'samples/receipts/magnit-3-proseverouralsk.jpg', expected: 409.0 },
]

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)

const rows = []

for (const sample of SAMPLES) {
  const bytes = await readFile(path.resolve(sample.file))
  const dataUrl = `data:image/jpeg;base64,${bytes.toString('base64')}`

  const result = await page.evaluate(
    async ({ dataUrl, withTesseract }) => {
      const images = await import('/src/features/receipts/images.ts')
      const qr = await import('/src/features/receipts/qr.ts')
      const parse = await import('/src/features/receipts/parse.ts')

      const dims = async (blob) => {
        const bitmap = await createImageBitmap(blob)
        const value = { w: bitmap.width, h: bitmap.height }
        bitmap.close?.()
        return value
      }

      const blob = await (await fetch(dataUrl)).blob()
      const oldPrepared = await images.prepareImage(blob)
      const newPrepared = await images.prepareReceipt(blob)

      const oldDims = await dims(oldPrepared.recognition)
      const newDims = await dims(newPrepared.recognition)

      const out = {
        old: {
          photoKb: Math.round(oldPrepared.photo.size / 1024),
          recKb: Math.round(oldPrepared.recognition.size / 1024),
          recW: oldDims.w,
          recH: oldDims.h,
          qr: null,
          total: null,
          raw: '',
        },
        new: {
          photoKb: Math.round(newPrepared.photo.size / 1024),
          recKb: Math.round(newPrepared.recognition.size / 1024),
          recW: newDims.w,
          recH: newDims.h,
          cropped: newPrepared.cropped,
          qr: null,
          total: null,
          raw: '',
        },
      }

      for (const key of ['old', 'new']) {
        const prepared = key === 'old' ? oldPrepared : newPrepared
        const raw = await qr.decodeQrFromImage(prepared.recognition)
        const fiscal = raw ? qr.parseFiscalQr(raw) : null
        out[key].qr = fiscal ? (fiscal.totalCents ?? 0) / 100 : null
      }

      if (withTesseract) {
        const tess = await import('/src/features/receipts/tesseract.ts')
        for (const key of ['old', 'new']) {
          const prepared = key === 'old' ? oldPrepared : newPrepared
          try {
            const text = await tess.recognizeWithTesseract(prepared.recognition)
            const parsed = parse.parseReceiptText(text)
            out[key].total = parsed.totalCents ? parsed.totalCents / 100 : null
            out[key].raw = text.replace(/\s+/g, ' ')
          } catch (error) {
            out[key].raw = `ошибка: ${String(error).slice(0, 60)}`
          }
        }
      }

      return out
    },
    { dataUrl, withTesseract },
  )

  const fmt = (v) => (v === null ? '—' : String(v))
  const hasTotal = (raw, expected) => {
    if (!raw || expected === null) return null
    const [int, dec] = expected.toFixed(2).split('.')
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
    const variants = [expected.toFixed(2), expected.toFixed(2).replace('.', ','), `${grouped} ${dec}`, `${grouped},${dec}`]
    return variants.some((v) => raw.includes(v))
  }

  console.log(`\n${path.basename(sample.file)}  (эталон: ${sample.expected ?? '—'})`)
  console.log(
    `  было:  хранение ${result.old.photoKb} КБ · распознавание ${result.old.recW}×${result.old.recH} ${result.old.recKb} КБ | QR ${fmt(result.old.qr)} | OCR ${fmt(result.old.total)}`,
  )
  console.log(
    `  стало: хранение ${result.new.photoKb} КБ · распознавание ${result.new.recW}×${result.new.recH} ${result.new.recKb} КБ | QR ${fmt(result.new.qr)} | OCR ${fmt(result.new.total)} | обрезано: ${result.new.cropped}`,
  )
  if (withTesseract && sample.expected !== null) {
    console.log(
      `  итог в тексте: было ${hasTotal(result.old.raw, sample.expected)} → стало ${hasTotal(result.new.raw, sample.expected)}`,
    )
  }

  rows.push({ name: path.basename(sample.file), expected: sample.expected, ...result })
}

await browser.close()

const sum = (fn) => rows.reduce((acc, r) => acc + fn(r), 0)
const known = rows.filter((r) => r.expected !== null)
const correct = (key) =>
  known.filter((r) => r[key].total !== null && Math.abs(r[key].total - r.expected) <= 0.02).length

console.log('\n=== сводка ===')
console.log(
  `QR найден: было ${sum((r) => (r.old.qr !== null ? 1 : 0))}/${rows.length} → стало ${sum((r) => (r.new.qr !== null ? 1 : 0))}/${rows.length}`,
)
if (withTesseract) {
  console.log(`Tesseract верно определил итог: было ${correct('old')}/${known.length} → стало ${correct('new')}/${known.length}`)
}
console.log(
  `Среднее хранение: было ${Math.round(sum((r) => r.old.photoKb) / rows.length)} КБ → стало ${Math.round(sum((r) => r.new.photoKb) / rows.length)} КБ`,
)
console.log(
  `Среднее распознавание: было ${Math.round(sum((r) => r.old.recKb) / rows.length)} КБ → стало ${Math.round(sum((r) => r.new.recKb) / rows.length)} КБ`,
)
console.log(`Обрезка сработала: ${rows.filter((r) => r.new.cropped).length}/${rows.length}`)
