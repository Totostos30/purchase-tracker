/**
 * Вариант B: обрезка и выпрямление через opencv.js (контуры + warpPerspective).
 *
 *   npm run dev
 *   node scripts/photo-opencv-demo.mjs "my_test_images/photo.jpg"
 *
 * Пайплайн как в сканерах документов:
 *   grayscale → GaussianBlur → Otsu → findContours → 4 угла → warpPerspective
 * Результат и наложение контура лежат в docs/photo-pipeline/opencv-*.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
const source = process.argv[2]
if (!source || !fs.existsSync(source)) {
  console.error('Укажите путь к фото: node scripts/photo-opencv-demo.mjs <файл>')
  process.exit(1)
}

const out = path.join('docs', 'photo-pipeline')
fs.mkdirSync(out, { recursive: true })

/* opencv.js отдаём как статику из public/vendor (в git не кладём) */
const vendor = path.join('public', 'vendor')
fs.mkdirSync(vendor, { recursive: true })
const opencvFile = path.join(vendor, 'opencv.js')
if (!fs.existsSync(opencvFile)) {
  fs.copyFileSync(path.join('node_modules', '@techstark', 'opencv-js', 'dist', 'opencv.js'), opencvFile)
  console.log('opencv.js скопирован в public/vendor (12,7 МБ)')
}

const prefix = path.basename(source).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 40)
const base64 = fs.readFileSync(source).toString('base64')

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })

await page.evaluate(async () => {
  const started = performance.now()
  await new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = '/vendor/opencv.js'
    script.onload = resolve
    script.onerror = reject
    document.head.appendChild(script)
  })

  // root.cv = factory(): в браузере это Promise с готовым модулем
  const exposed = window.cv
  const module = exposed && typeof exposed.then === 'function'
    ? await exposed
    : typeof exposed === 'function'
      ? await exposed()
      : exposed
  if (!module?.Mat) throw new Error('opencv.js загрузился, но модуль пустой')
  window.cv = module
  console.log('opencv готов за', Math.round(performance.now() - started), 'мс')
})

const result = await page.evaluate(async (payload) => {
  const cv = window.cv
  const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  const bitmap = await createImageBitmap(blob)

  const snap = document.createElement('canvas')
  snap.width = bitmap.width
  snap.height = bitmap.height
  snap.getContext('2d').drawImage(bitmap, 0, 0)

  const started = performance.now()
  const src = cv.imread(snap)
  const gray = new cv.Mat()
  const blur = new cv.Mat()
  const edges = new cv.Mat()
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()

  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
  cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT)
  cv.threshold(blur, edges, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)
  cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)

  // Самый крупный контур, похожий на документ
  let best = null
  let bestArea = 0
  const frameArea = src.rows * src.cols
  for (let index = 0; index < contours.size(); index++) {
    const contour = contours.get(index)
    const area = cv.contourArea(contour)
    if (area < frameArea * 0.12 || area < bestArea) {
      contour.delete()
      continue
    }
    const perimeter = cv.arcLength(contour, true)
    const approx = new cv.Mat()
    cv.approxPolyDP(contour, approx, 0.02 * perimeter, true)
    if (approx.rows === 4) {
      bestArea = area
      best?.delete()
      best = approx
    } else {
      approx.delete()
    }
    contour.delete()
  }

  if (!best) {
    self.__cvResult = { ok: false }
    return { ok: false, elapsed: performance.now() - started }
  }

  // Упорядочиваем углы: TL, TR, BR, BL
  const points = []
  for (let index = 0; index < 4; index++) {
    points.push({ x: best.data32S[index * 2], y: best.data32S[index * 2 + 1] })
  }
  const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y))
  const tl = bySum[0]
  const br = bySum[3]
  const byDiff = [...points].sort((a, b) => a.y - a.x - (b.y - b.x))
  const tr = byDiff[0]
  const bl = byDiff[3]

  const widthTop = Math.hypot(tr.x - tl.x, tr.y - tl.y)
  const widthBottom = Math.hypot(br.x - bl.x, br.y - bl.y)
  const heightLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y)
  const heightRight = Math.hypot(br.x - tr.x, br.y - tr.y)
  const targetWidth = Math.round(Math.max(widthTop, widthBottom))
  const targetHeight = Math.round(Math.max(heightLeft, heightRight))

  const from = cv.matFromArray(4, 1, cv.CV_32FC2, [
    tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y,
  ])
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0, 0, targetWidth - 1, 0, targetWidth - 1, targetHeight - 1, 0, targetHeight - 1,
  ])
  const transform = cv.getPerspectiveTransform(from, to)
  const warped = new cv.Mat()
  cv.warpPerspective(src, warped, transform, new cv.Size(targetWidth, targetHeight), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar())

  // Наложение найденного контура на исходник
  const overlayCanvas = document.createElement('canvas')
  overlayCanvas.width = src.cols
  overlayCanvas.height = src.rows
  const ctx = overlayCanvas.getContext('2d')
  ctx.drawImage(snap, 0, 0)
  ctx.strokeStyle = '#63d6cb'
  ctx.lineWidth = Math.max(4, src.cols * 0.006)
  ctx.beginPath()
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y)
    else ctx.lineTo(point.x, point.y)
  })
  ctx.closePath()
  ctx.stroke()
  points.forEach((point) => {
    ctx.fillStyle = '#63d6cb'
    ctx.beginPath()
    ctx.arc(point.x, point.y, Math.max(6, src.cols * 0.008), 0, Math.PI * 2)
    ctx.fill()
  })

  const warpedCanvas = document.createElement('canvas')
  warpedCanvas.width = targetWidth
  warpedCanvas.height = targetHeight
  cv.imshow(warpedCanvas, warped)

  const elapsed = performance.now() - started
  const warpedPng = warpedCanvas.toDataURL('image/jpeg', 0.9)
  const overlayPng = overlayCanvas.toDataURL('image/jpeg', 0.9)

  src.delete()
  gray.delete()
  blur.delete()
  edges.delete()
  contours.delete()
  hierarchy.delete()
  best.delete()
  from.delete()
  to.delete()
  transform.delete()
  warped.delete()

  return {
    ok: true,
    elapsed,
    size: { w: bitmap.width, h: bitmap.height },
    target: { w: targetWidth, h: targetHeight },
    corners: { tl, tr, br, bl },
    warped: warpedPng,
    overlay: overlayPng,
  }
}, { base64 })

if (!result.ok) {
  console.error('openCV не нашёл четырёхугольник документа')
  await browser.close()
  process.exit(2)
}

const write = (dataUrl, name) =>
  fs.writeFileSync(path.join(out, name), Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'))

write(result.overlay, `${prefix}-opencv-01-quad.jpg`)
write(result.warped, `${prefix}-opencv-02-warped.jpg`)

const kb = (bytes) => `${Math.round(bytes / 1024)} КБ`
const warpedBytes = fs.statSync(path.join(out, `${prefix}-opencv-02-warped.jpg`)).size
const original = fs.statSync(source).size

const html = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:28px 30px 34px; background:#eff1e8; color:#1b1f1c; font:14px/1.5 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 4px; font-size:19px; font-weight:680 }
  p.sub { margin:0 0 18px; color:#5b625c; font-size:13px }
  .steps { display:grid; grid-template-columns:repeat(3,1fr); gap:14px }
  .step { background:#fff; border-radius:16px; padding:12px; display:flex; flex-direction:column; gap:7px }
  .step img { width:100%; border-radius:10px; display:block; background:#0b0f0c; max-height:420px; object-fit:contain }
  .num { font-size:11px; color:#9aa196; letter-spacing:.03em }
  .meta { font-size:12px; color:#5b625c; line-height:1.45 }
  .facts { margin-top:16px; background:#fff; border-radius:16px; padding:14px 16px; font-size:13px; line-height:1.6 }
  code { background:#eff1e8; border-radius:5px; padding:1px 5px; font-size:12px }
</style>
<h1>Вариант B: opencv.js — контур и выпрямление</h1>
<p class="sub">${path.basename(source)} · ${result.size.w}×${result.size.h} · ${kb(original)} · обработка ${Math.round(result.elapsed)} мс</p>
<div class="steps">
  <div class="step">
    <img src="data:image/jpeg;base64,${result.overlay.split(',')[1]}" alt="контур">
    <span class="num">1 · КОНТУР НАЙДЕН</span>
    <span class="meta">углы: (${Math.round(result.corners.tl.x)}, ${Math.round(result.corners.tl.y)}),
      (${Math.round(result.corners.tr.x)}, ${Math.round(result.corners.tr.y)}),
      (${Math.round(result.corners.br.x)}, ${Math.round(result.corners.br.y)}),
      (${Math.round(result.corners.bl.x)}, ${Math.round(result.corners.bl.y)})</span>
  </div>
  <div class="step">
    <img src="data:image/jpeg;base64,${result.warped.split(',')[1]}" alt="выпрямлено">
    <span class="num">2 · ВЫПРЯМЛЕНО</span>
    <span class="meta">${result.target.w}×${result.target.h} · ${kb(warpedBytes)}<br>perspective warp по четырём углам</span>
  </div>
  <div class="step">
    <span class="num">3 · ЧТО ЭТО ЗНАЧИТ</span>
    <span class="meta">Сканеры работают именно так: нашли четырёхугольник бумаги, посчитали его размеры и растянули трапецию в прямоугольник.
    Текст становится ровным даже при съёмке под углом, а лишний фон исчезает полностью.</span>
  </div>
</div>
<div class="facts">
  <b>Цена варианта B:</b> opencv.js — <b>12,7 МБ</b> в бандле (сейчас APK 1,6 МБ). Загружать его можно лениво: только в момент скана, и держать вне precache service worker'а, чтобы установка и обновления оставались быстрыми.
</div>`

const sheet = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 })
await sheet.setContent(html, { waitUntil: 'networkidle' })
await sheet.screenshot({ path: path.join(out, `${prefix}-opencv-steps.png`), fullPage: true })
await browser.close()

console.log(`углы: ${JSON.stringify(result.corners)}`)
console.log(`выпрямлено: ${result.target.w}×${result.target.h} (${kb(warpedBytes)})`)
console.log(`время opencv: ${Math.round(result.elapsed)} мс`)
console.log(`лист: ${path.join(out, `${prefix}-opencv-steps.png`)}`)
