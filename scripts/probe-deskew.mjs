/**
 * Проверка выравнивания наклона: синтетический чек под разными углами
 * и реальное фото, повёрнутое на ±6°. Сравниваем итог и число позиций
 * с deskew и без.
 * Запуск: node scripts/probe-deskew.mjs
 */
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const base = process.env.URL ?? 'http://127.0.0.1:5179'

const CASES = [
  { file: 'samples/synthetic/simple-receipt.png', expected: 310.05, angles: [0, 4, 7, -6] },
  { file: 'samples/receipts/paterochka-3-fixogram.jpg', expected: 247.96, angles: [0, 6, -6] },
]

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForTimeout(400)

for (const testCase of CASES) {
  const bytes = await readFile(path.resolve(testCase.file))
  const mime = testCase.file.endsWith('.png') ? 'image/png' : 'image/jpeg'
  const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`
  console.log(`\n${path.basename(testCase.file)} (эталон ${testCase.expected})`)

  for (const degrees of testCase.angles) {
    const out = await page.evaluate(
      async ({ dataUrl, degrees }) => {
        const images = await import('/src/features/receipts/images.ts')
        const parse = await import('/src/features/receipts/parse.ts')
        const tess = await import('/src/features/receipts/tesseract.ts')

        const source = await (await fetch(dataUrl)).blob()
        const bitmap = await createImageBitmap(source)

        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width + 140
        canvas.height = bitmap.height + 140
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.translate(canvas.width / 2, canvas.height / 2)
        ctx.rotate((degrees * Math.PI) / 180)
        ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
        bitmap.close?.()
        const rotated = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))

        const read = async (options) => {
          const prepared = await images.prepareReceipt(rotated, options)
          const text = await tess.recognizeWithTesseract(prepared.recognition)
          const parsed = parse.parseReceiptText(text)
          return {
            skew: prepared.skew,
            total: parsed.totalCents ? parsed.totalCents / 100 : null,
            items: parsed.items.length,
          }
        }

        return { plain: await read({ deskew: false }), deskew: await read({ deskew: true }) }
      },
      { dataUrl, degrees },
    )

    const fmt = (v) => String(v ?? '—').padStart(7)
    const ok = (v) => (v !== null && Math.abs(v - testCase.expected) <= 0.02 ? '✓' : '✗')
    console.log(
      `  поворот ${String(degrees).padStart(3)}°: без deskew ${fmt(out.plain.total)} ${ok(out.plain.total)} (поз. ${out.plain.items}) | с deskew ${fmt(out.deskew.total)} ${ok(out.deskew.total)} (поз. ${out.deskew.items}), наклон ${out.deskew.skew}°`,
    )
  }
}

await browser.close()
