/**
 * Прогон обработки на конкретном фото пользователя.
 *
 *   node scripts/photo-pipeline-one.mjs "my_test_images/photo.jpg"
 *
 * Раскладывает шаги в docs/photo-pipeline/<имя>-NN-*.jpg и печатает цифры.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
const source = process.argv[2]
if (!source || !fs.existsSync(source)) {
  console.error('Укажите путь к фото: node scripts/photo-pipeline-one.mjs <файл>')
  process.exit(1)
}

const out = path.join('docs', 'photo-pipeline')
fs.mkdirSync(out, { recursive: true })
const prefix = path.basename(source).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 40)
const base64 = fs.readFileSync(source).toString('base64')

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })

const result = await page.evaluate(async (payload) => {
  const module = await import('/src/features/receipts/images.ts')
  const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'image/jpeg' })

  const started = performance.now()
  const prepared = await module.prepareReceipt(blob)
  const elapsed = performance.now() - started
  const info = await module.inspectPhoto(blob)

  const toDataUrl = (source) =>
    new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsDataURL(source)
    })

  const bitmap = await createImageBitmap(blob)
  const k = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * k)
  const h = Math.round(bitmap.height * k)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, w, h)
  const frame = ctx.getImageData(0, 0, w, h)
  for (let i = 0; i < frame.data.length; i += 4) {
    const gray = frame.data[i] * 0.299 + frame.data[i + 1] * 0.587 + frame.data[i + 2] * 0.114
    frame.data[i] = gray
    frame.data[i + 1] = gray
    frame.data[i + 2] = gray
  }
  ctx.putImageData(frame, 0, 0)
  if (info.box) {
    ctx.strokeStyle = '#63d6cb'
    ctx.lineWidth = 6
    ctx.strokeRect(info.box.x * k, info.box.y * k, info.box.w * k, info.box.h * k)
  }

  const recognitionSize = await new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.width, h: img.height })
    img.src = URL.createObjectURL(prepared.recognition)
  })

  return {
    info,
    elapsed,
    original: await toDataUrl(blob),
    analysis: canvas.toDataURL('image/png'),
    photo: await toDataUrl(prepared.photo),
    recognition: await toDataUrl(prepared.recognition),
    originalBytes: blob.size,
    photoBytes: prepared.photo.size,
    recognitionBytes: prepared.recognition.size,
    photoSize: { w: prepared.width, h: prepared.height },
    recognitionSize,
  }
}, { base64 })

const write = (dataUrl, name) =>
  fs.writeFileSync(path.join(out, name), Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'))

write(result.original, `${prefix}-00-scene.jpg`)
write(result.analysis, `${prefix}-01-analysis.png`)
write(result.photo, `${prefix}-02-crop.jpg`)
write(result.recognition, `${prefix}-03-recognition.jpg`)

const kb = (bytes) => `${Math.round(bytes / 1024)} КБ`
const { info } = result

const html = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:28px 30px 34px; background:#eff1e8; color:#1b1f1c; font:14px/1.5 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 4px; font-size:19px; font-weight:680 }
  p.sub { margin:0 0 18px; color:#5b625c; font-size:13px }
  .steps { display:grid; grid-template-columns:repeat(4,1fr); gap:14px }
  .step { background:#fff; border-radius:16px; padding:12px; display:flex; flex-direction:column; gap:7px }
  .step img { width:100%; border-radius:10px; display:block; background:#0b0f0c; max-height:360px; object-fit:contain }
  .num { font-size:11px; color:#9aa196; letter-spacing:.03em }
  .meta { font-size:12px; color:#5b625c; line-height:1.45 }
  .facts { margin-top:16px; background:#fff; border-radius:16px; padding:14px 16px; font-size:13px; line-height:1.55 }
</style>
<h1>Обработка вашего фото</h1>
<p class="sub">${path.basename(source)} · ${info.width}×${info.height} · ${kb(result.originalBytes)} · ${Math.round(result.elapsed)} мс</p>
<div class="steps">
  <div class="step">
    <img src="data:image/jpeg;base64,${result.original.split(',')[1]}" alt="исходник">
    <span class="num">0 · С КАМЕРЫ</span>
    <span class="meta">${info.width}×${info.height} · ${kb(result.originalBytes)}</span>
  </div>
  <div class="step">
    <img src="data:image/png;base64,${result.analysis.split(',')[1]}" alt="анализ">
    <span class="num">1 · АНАЛИЗ ${info.analysisWidth}×${info.analysisHeight}</span>
    <span class="meta">фон ${info.mean}, порог ${info.threshold}<br>${info.box ? `рамка ${info.box.w}×${info.box.h}` : 'обрезка не сработала'}</span>
  </div>
  <div class="step">
    <img src="data:image/jpeg;base64,${result.photo.split(',')[1]}" alt="обрезка">
    <span class="num">2 · ОБРЕЗКА ДЛЯ ПРЕВЬЮ</span>
    <span class="meta">${result.photoSize.w}×${result.photoSize.h} · ${kb(result.photoBytes)}</span>
  </div>
  <div class="step">
    <img src="data:image/jpeg;base64,${result.recognition.split(',')[1]}" alt="для ИИ">
    <span class="num">3 · ДЛЯ ИИ</span>
    <span class="meta">${result.recognitionSize.w}×${result.recognitionSize.h} · ${kb(result.recognitionBytes)}<br>наклон ${info.skew}° ${Math.abs(info.skew) >= 0.7 ? '— выровнен' : '— в допуске'}</span>
  </div>
</div>
<div class="facts">
  Размер для модели: <b>${kb(result.recognitionBytes)}</b> (${Math.round((result.recognitionBytes / result.originalBytes) * 100)}% от исходника),
  обрезка: <b>${info.cropped ? 'сработала' : 'не сработала'}</b>, наклон: <b>${info.skew}°</b>, обработка: <b>${Math.round(result.elapsed)} мс</b>.
</div>`

const sheet = await browser.newPage({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: 2 })
await sheet.setContent(html, { waitUntil: 'networkidle' })
await sheet.screenshot({ path: path.join(out, `${prefix}-steps.png`), fullPage: true })
await browser.close()

console.log(`файл: ${source}`)
console.log(`размер: ${info.width}×${info.height} (${kb(result.originalBytes)})`)
console.log(`фон ${info.mean}, порог ${info.threshold}`)
console.log(`рамка: ${info.box ? `${info.box.w}×${info.box.h} @ ${info.box.x},${info.box.y}` : 'нет'}`)
console.log(`обрезка: ${info.cropped}, наклон: ${info.skew}°`)
console.log(`превью: ${result.photoSize.w}×${result.photoSize.h} (${kb(result.photoBytes)})`)
console.log(`для ИИ: ${result.recognitionSize.w}×${result.recognitionSize.h} (${kb(result.recognitionBytes)})`)
console.log(`время: ${Math.round(result.elapsed)} мс`)
console.log(`лист: ${path.join(out, `${prefix}-steps.png`)}`)
