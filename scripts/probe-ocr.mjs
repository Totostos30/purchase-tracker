/**
 * Печатает сырой текст Tesseract для одного фото: старый и новый пайплайн.
 * Запуск: node scripts/probe-ocr.mjs samples/receipts/paterochka-2-pikabu.jpg
 */
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const file = process.argv[2] ?? 'samples/receipts/paterochka-2-pikabu.jpg'
const base = process.env.URL ?? 'http://127.0.0.1:5179'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForTimeout(400)

const bytes = await readFile(path.resolve(file))
const dataUrl = `data:image/jpeg;base64,${bytes.toString('base64')}`

const out = await page.evaluate(async (dataUrl) => {
  const images = await import('/src/features/receipts/images.ts')
  const tess = await import('/src/features/receipts/tesseract.ts')
  const blob = await (await fetch(dataUrl)).blob()
  const oldPrepared = await images.prepareImage(blob)
  const newPrepared = await images.prepareReceipt(blob)
  const oldText = await tess.recognizeWithTesseract(oldPrepared.blob)
  const newText = await tess.recognizeWithTesseract(newPrepared.blob)
  return {
    old: { size: `${oldPrepared.width}×${oldPrepared.height}`, text: oldText },
    new: { size: `${newPrepared.width}×${newPrepared.height}`, cropped: newPrepared.cropped, text: newText },
  }
}, dataUrl)

for (const key of ['old', 'new']) {
  console.log(`\n=== ${key} (${out[key].size}${out[key].cropped ? ', обрезано' : ''}) ===`)
  console.log(out[key].text.trim().slice(-1400))
}

await browser.close()
