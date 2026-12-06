/**
 * Готовит офлайн-распознавание (Tesseract):
 * скачивает русскую модель и раскладывает worker/wasm из node_modules в public/tesseract.
 * Ассеты не лежат в git (~10 МБ) — они восстанавливаются этой командой.
 *
 * Запускается автоматически перед `npm run dev` и `npm run build`.
 */
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const OUT = path.resolve('public/tesseract')
const LANG = path.join(OUT, 'lang')
const MODEL_URL = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/rus.traineddata'

const COPIES = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', 'tesseract-core-simd-lstm.wasm'],
]

async function sizeOf(file) {
  try {
    const info = await stat(file)
    return info.size
  } catch {
    return 0
  }
}

await mkdir(LANG, { recursive: true })

for (const [from, to] of COPIES) {
  const target = path.join(OUT, to)
  if (existsSync(target) && (await sizeOf(target)) > 1000) {
    console.log(`· ${to} уже есть`)
    continue
  }
  if (!existsSync(from)) {
    console.error(`! не найден ${from} — выполните npm install`)
    process.exitCode = 1
    continue
  }
  await copyFile(from, target)
  console.log(`↓ ${to}`)
}

const modelPath = path.join(LANG, 'rus.traineddata')
if ((await sizeOf(modelPath)) > 1_000_000) {
  console.log('· rus.traineddata уже есть')
} else {
  console.log('↓ rus.traineddata (~3,7 МБ)…')
  try {
    const response = await fetch(MODEL_URL)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.byteLength < 1_000_000) throw new Error('файл подозрительно маленький')
    await writeFile(modelPath, buffer)
    console.log(`  готово: ${(buffer.byteLength / 1024 / 1024).toFixed(1)} МБ`)
  } catch (error) {
    console.error(`! не удалось скачать модель: ${error.message}`)
    console.error('  офлайн-распознавание будет недоступно, остальное приложение работает')
  }
}

console.log('Tesseract-ассеты: public/tesseract')
