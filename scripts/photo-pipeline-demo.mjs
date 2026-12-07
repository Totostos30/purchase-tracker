/**
 * Демонстрация обработки фото чека: реальный код приложения шаг за шагом.
 *
 *   npm run dev  → node scripts/photo-pipeline-demo.mjs
 *
 * Берёт два тестовых снимка (тёмный стол и светлый с наклоном), прогоняет
 * настоящий prepareReceipt из src/features/receipts/images.ts через dev-сервер
 * и раскладывает шаги в docs/photo-pipeline.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
const out = path.join('docs', 'photo-pipeline')
fs.mkdirSync(out, { recursive: true })

const SAMPLES = [
  { id: 'dark', file: 'sample-scene.jpg', title: 'Тёмный стол: чек занимает часть кадра' },
  { id: 'skew', synthetic: 4, title: 'Текст под наклоном 4°: выравнивание' },
]

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })

const runs = []

for (const sample of SAMPLES) {
  const base64 = sample.file
    ? fs.readFileSync(path.join(out, sample.file)).toString('base64')
    : null
  const result = await page.evaluate(async (payload) => {
    const module = await import('/src/features/receipts/images.ts')

    let blob
    if (payload.synthetic !== null) {
      // Чек с наклоном: белая бумага и строки текста под углом
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 1600
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.rotate((payload.synthetic * Math.PI) / 180)
      ctx.fillStyle = '#111111'
      ctx.font = '26px Arial'
      for (let line = 0; line < 28; line++) {
        ctx.fillText('Молоко 3,2% 1 л          89.99', -430, -660 + line * 48)
      }
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    } else {
      const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0))
      blob = new Blob([bytes], { type: 'image/jpeg' })
    }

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

    // Уменьшенная копия в серых тонах с рамкой найденной области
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
    const analysis = canvas.toDataURL('image/png')

    const recognitionSizes = await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ w: img.width, h: img.height })
      img.src = URL.createObjectURL(prepared.recognition)
    })

    return {
      info,
      elapsed,
      original: await toDataUrl(blob),
      analysis,
      photo: await toDataUrl(prepared.photo),
      recognition: await toDataUrl(prepared.recognition),
      originalBytes: blob.size,
      photoBytes: prepared.photo.size,
      recognitionBytes: prepared.recognition.size,
      photoSize: { w: prepared.width, h: prepared.height },
      recognitionSize: recognitionSizes,
    }
  }, { base64, synthetic: sample.synthetic ?? null })

  const write = (dataUrl, name) =>
    fs.writeFileSync(
      path.join(out, name),
      Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'),
    )

  write(result.original, `${sample.id}-00-scene.jpg`)
  write(result.analysis, `${sample.id}-01-analysis.png`)
  write(result.photo, `${sample.id}-02-crop-1600.jpg`)
  write(result.recognition, `${sample.id}-03-recognition-2000.jpg`)

  runs.push({ ...sample, ...result })
  console.log(
    `${sample.id}: ${result.info.width}×${result.info.height} → наклон ${result.info.skew}°, ` +
      `обрезка ${result.info.cropped}, ${Math.round(result.elapsed)} мс`,
  )
}

const kb = (bytes) => `${Math.round(bytes / 1024)} КБ`

function column(run) {
  const { info } = run
  return `
  <div class="step">
    <img src="data:image/jpeg;base64,${run.original.split(',')[1]}" alt="исходник">
    <span class="num">0 · С КАМЕРЫ</span>
    <span class="meta">${info.width}×${info.height} · ${kb(run.originalBytes)}</span>
  </div>
  <div class="step">
    <img src="data:image/png;base64,${run.analysis.split(',')[1]}" alt="анализ">
    <span class="num">1 · АНАЛИЗ ${info.analysisWidth}×${info.analysisHeight}</span>
    <span class="meta">фон ${info.mean}, порог ${info.threshold}<br>${info.box ? `рамка ${info.box.w}×${info.box.h}` : 'без обрезки'}</span>
  </div>
  <div class="step">
    <img src="data:image/jpeg;base64,${run.photo.split(',')[1]}" alt="обрезка">
    <span class="num">2 · ОБРЕЗКА</span>
    <span class="meta">${run.photoSize.w}×${run.photoSize.h} · ${kb(run.photoBytes)}<br>JPEG q=0.85 для превью</span>
  </div>
  <div class="step">
    <img src="data:image/jpeg;base64,${run.recognition.split(',')[1]}" alt="для ИИ">
    <span class="num">3 · ДЛЯ ИИ</span>
    <span class="meta">${run.recognitionSize.w}×${run.recognitionSize.h} · ${kb(run.recognitionBytes)}<br>наклон ${info.skew}° ${Math.abs(info.skew) >= 0.7 ? '— выровнен' : '— в допуске'}</span>
  </div>`
}

const rows = runs
  .map(
    (run) => `
  <section class="row">
    <h2>${run.title} <span class="time">${Math.round(run.elapsed)} мс</span></h2>
    <div class="steps">${column(run)}</div>
  </section>`,
  )
  .join('\n')

const html = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:32px 36px 40px; background:#eff1e8; color:#1b1f1c; font:14px/1.5 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 4px; font-size:21px; font-weight:680 }
  p.sub { margin:0 0 20px; color:#5b625c; font-size:13px }
  .row { background:#fff; border-radius:18px; padding:16px 16px 18px; margin-bottom:16px }
  .row h2 { margin:0 0 12px; font-size:15px; font-weight:640 }
  .time { font-weight:400; color:#7a8079; font-size:12.5px; margin-left:6px }
  .steps { display:grid; grid-template-columns:repeat(4,1fr); gap:14px }
  .step { display:flex; flex-direction:column; gap:6px }
  .step img { width:100%; border-radius:10px; display:block; background:#0b0f0c; max-height:320px; object-fit:contain }
  .num { font-size:11px; color:#9aa196; letter-spacing:.03em }
  .meta { font-size:12px; color:#5b625c; line-height:1.45 }
  code { background:#eff1e8; border-radius:5px; padding:1px 5px; font-size:12px }
</style>
<h1>Как обрабатывается фото чека</h1>
<p class="sub">Два прогона настоящего <code>prepareReceipt()</code> из приложения: тёмный стол и наклонённый чек. Промежуточные шаги — те же данные, что получает ИИ.</p>
${rows}`

const sheet = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
await sheet.setContent(html, { waitUntil: 'networkidle' })
await sheet.screenshot({ path: path.join(out, 'pipeline.png'), fullPage: true })
await browser.close()

console.log('лист:', path.join(out, 'pipeline.png'), kb(fs.statSync(path.join(out, 'pipeline.png')).size))
