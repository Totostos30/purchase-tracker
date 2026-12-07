/**
 * Эксперимент с настройками детекции прямоугольника чека (opencv.js).
 *
 *   npm run dev
 *   node scripts/photo-opencv-variants.mjs "my_test_images/фото.jpg"
 *
 * Прогоняет несколько наборов параметров на одном фото и собирает лист,
 * где видно, какой четырёхугольник/прямоугольник нашёлся в каждом варианте.
 * Выпрямление не делается — только детекция.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
const source = process.argv[2]
if (!source || !fs.existsSync(source)) {
  console.error('Укажите путь к фото')
  process.exit(1)
}

const out = path.join('docs', 'photo-pipeline')
fs.mkdirSync(out, { recursive: true })
const vendor = path.join('public', 'vendor')
fs.mkdirSync(vendor, { recursive: true })
if (!fs.existsSync(path.join(vendor, 'opencv.js'))) {
  fs.copyFileSync(path.join('node_modules', '@techstark', 'opencv-js', 'dist', 'opencv.js'), path.join(vendor, 'opencv.js'))
}

const prefix = path.basename(source).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 40)
const base64 = fs.readFileSync(source).toString('base64')

/** Варианты настроек */
const VARIANTS = [
  { id: 'v1', title: 'База: Otsu, blur 5, approx 2%', blur: 5, threshold: 'otsu', morph: 'none', kernel: 0, approx: 0.02, minArea: 0.12, mode: 'list' },
  { id: 'v2', title: 'Otsu + close 7, внешние контуры', blur: 5, threshold: 'otsu', morph: 'close', kernel: 7, approx: 0.02, minArea: 0.12, mode: 'external' },
  { id: 'v3', title: 'Otsu + close 11, approx 4%', blur: 9, threshold: 'otsu', morph: 'close', kernel: 11, approx: 0.04, minArea: 0.15, mode: 'external' },
  { id: 'v4', title: 'Otsu инвертированный (светлый фон)', blur: 5, threshold: 'otsuInv', morph: 'close', kernel: 7, approx: 0.03, minArea: 0.12, mode: 'external' },
  { id: 'v5', title: 'Canny 50/150 + dilate 3, approx 3%', blur: 5, threshold: 'canny', morph: 'dilate', kernel: 3, approx: 0.03, minArea: 0.12, mode: 'external' },
  { id: 'v6', title: 'Адаптивный порог 31/10 + close 7', blur: 3, threshold: 'adaptive', morph: 'close', kernel: 7, approx: 0.03, minArea: 0.12, mode: 'external' },
  { id: 'v7', title: 'Otsu + close 15, approx 1%, min 8%', blur: 7, threshold: 'otsu', morph: 'close', kernel: 15, approx: 0.01, minArea: 0.08, mode: 'external' },
  { id: 'v8', title: 'Otsu + close 9 → convexHull, approx 5%', blur: 9, threshold: 'otsu', morph: 'close', kernel: 9, approx: 0.05, minArea: 0.18, mode: 'external', hull: true },
  { id: 'v9', title: 'Otsu + close 25 (склейка бумаги)', blur: 7, threshold: 'otsu', morph: 'close', kernel: 25, approx: 0.02, minArea: 0.2, mode: 'external' },
  { id: 'v10', title: 'LAB-яркость + Otsu + close 9', blur: 5, threshold: 'lab', morph: 'close', kernel: 9, approx: 0.02, minArea: 0.15, mode: 'external' },
  { id: 'v11', title: 'Otsu + close 11, без касания краёв', blur: 7, threshold: 'otsu', morph: 'close', kernel: 11, approx: 0.02, minArea: 0.12, mode: 'external', insideOnly: true },
]

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })

await page.evaluate(async () => {
  await new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = '/vendor/opencv.js'
    script.onload = resolve
    script.onerror = reject
    document.head.appendChild(script)
  })
  const exposed = window.cv
  const module = exposed && typeof exposed.then === 'function' ? await exposed : awaitedFactory(exposed)
  function awaitedFactory(value) {
    return typeof value === 'function' ? value() : Promise.resolve(value)
  }
  if (!module?.Mat) throw new Error('opencv.js не инициализировался')
  window.cv = module
})

const results = await page.evaluate(async (payload) => {
  const cv = window.cv
  const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  const bitmap = await createImageBitmap(blob)

  const snap = document.createElement('canvas')
  snap.width = bitmap.width
  snap.height = bitmap.height
  snap.getContext('2d').drawImage(bitmap, 0, 0)

  const src = cv.imread(snap)
  const gray = new cv.Mat()
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
  const frameArea = src.rows * src.cols

  function orderCorners(points) {
    const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y))
    const byDiff = [...points].sort((a, b) => a.y - a.x - (b.y - b.x))
    return { tl: bySum[0], br: bySum[3], tr: byDiff[0], bl: byDiff[3] }
  }

  function run(variant) {
    const started = performance.now()
    const blur = new cv.Mat()
    const mask = new cv.Mat()
    const work = new cv.Mat()

    if (variant.blur > 0) {
      const size = variant.blur % 2 === 0 ? variant.blur + 1 : variant.blur
      cv.GaussianBlur(gray, blur, new cv.Size(size, size), 0, 0, cv.BORDER_DEFAULT)
    } else {
      gray.copyTo(blur)
    }

    if (variant.threshold === 'otsu') {
      cv.threshold(blur, mask, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)
    } else if (variant.threshold === 'otsuInv') {
      cv.threshold(blur, mask, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU)
    } else if (variant.threshold === 'lab') {
      const lab = new cv.Mat()
      cv.cvtColor(src, lab, cv.COLOR_RGBA2RGB)
      cv.cvtColor(lab, blur, cv.COLOR_RGB2Lab)
      const channels = new cv.MatVector()
      cv.split(blur, channels)
      channels.get(0).copyTo(mask)
      cv.threshold(mask, mask, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)
      channels.delete()
      lab.delete()
    } else if (variant.threshold === 'adaptive') {
      cv.adaptiveThreshold(blur, mask, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 31, 10)
    } else {
      cv.Canny(blur, mask, 50, 150, 3, false)
    }

    if (variant.morph === 'close' && variant.kernel > 0) {
      const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(variant.kernel, variant.kernel))
      cv.morphologyEx(mask, work, cv.MORPH_CLOSE, kernel)
      kernel.delete()
    } else if (variant.morph === 'dilate' && variant.kernel > 0) {
      const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(variant.kernel, variant.kernel))
      cv.dilate(mask, work, kernel)
      kernel.delete()
    } else {
      mask.copyTo(work)
    }

    const contours = new cv.MatVector()
    const hierarchy = new cv.Mat()
    cv.findContours(work, contours, hierarchy, variant.mode === 'external' ? cv.RETR_EXTERNAL : cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)

    let best = null
    let bestArea = 0
    let bestKind = 'none'
    let totalContours = contours.size()

    for (let index = 0; index < contours.size(); index++) {
      const contour = contours.get(index)
      const area = cv.contourArea(contour)
      if (area < frameArea * variant.minArea) {
        contour.delete()
        continue
      }

      if (variant.insideOnly) {
        // Выбрасываем контуры, которые упираются в рамку кадра: у чека должны быть свои углы
        let touching = 0
        const rect = cv.boundingRect(contour)
        if (rect.x <= 2) touching++
        if (rect.y <= 2) touching++
        if (rect.x + rect.width >= src.cols - 2) touching++
        if (rect.y + rect.height >= src.rows - 2) touching++
        if (touching >= 1) {
          contour.delete()
          continue
        }
      }

      let shape = contour
      let hullMat = null
      if (variant.hull) {
        hullMat = new cv.Mat()
        cv.convexHull(contour, hullMat, false, true)
        shape = hullMat
      }

      const perimeter = cv.arcLength(shape, true)
      const approx = new cv.Mat()
      cv.approxPolyDP(shape, approx, variant.approx * perimeter, true)

      if (area > bestArea) {
        bestArea = area
        best?.points?.length && null
        if (best?.mat) best.mat.delete()
        if (approx.rows === 4) {
          const quad = []
          for (let i = 0; i < 4; i++) quad.push({ x: approx.data32S[i * 2], y: approx.data32S[i * 2 + 1] })
          best = { mat: approx, kind: 'quad', points: quad }
          bestKind = 'quad'
        } else {
          // Четырёхугольник не получился — показываем минимальный прямоугольник
          const rect = cv.minAreaRect(contour)
          const vertices = cv.RotatedRect.points(rect)
          best = { mat: approx, kind: 'rect', points: vertices.map((point) => ({ x: point.x, y: point.y })) }
          bestKind = 'rect'
        }
      } else {
        approx.delete()
      }

      hullMat?.delete()
      contour.delete()
    }

    const elapsed = performance.now() - started
    const detected = best ?? null

    // Рисуем исходник с найденной фигурой
    const canvas = document.createElement('canvas')
    canvas.width = src.cols
    canvas.height = src.rows
    const ctx = canvas.getContext('2d')
    ctx.drawImage(snap, 0, 0)
    if (detected) {
      const points = detected.points
      ctx.strokeStyle = detected.kind === 'quad' ? '#63d6cb' : '#f0c36b'
      ctx.lineWidth = Math.max(4, src.cols * 0.005)
      ctx.beginPath()
      points.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)))
      ctx.closePath()
      ctx.stroke()
      ctx.fillStyle = detected.kind === 'quad' ? '#63d6cb' : '#f0c36b'
      points.forEach((point) => {
        ctx.beginPath()
        ctx.arc(point.x, point.y, Math.max(7, src.cols * 0.009), 0, Math.PI * 2)
        ctx.fill()
      })
    }

    contours.delete()
    hierarchy.delete()
    blur.delete()
    mask.delete()
    work.delete()
    best?.mat?.delete()

    return {
      id: variant.id,
      title: variant.title,
      kind: detected?.kind ?? 'none',
      corners: detected ? orderCorners(detected.points) : null,
      areaShare: detected ? Math.round((bestArea / frameArea) * 100) / 100 : 0,
      contours: totalContours,
      elapsed,
      image: canvas.toDataURL('image/jpeg', 0.88),
    }
  }

  const all = []
  for (const variant of payload.variants) all.push(run(variant))

  src.delete()
  gray.delete()
  return all
}, { base64, variants: VARIANTS })

const write = (dataUrl, name) =>
  fs.writeFileSync(path.join(out, name), Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'))

for (const item of results) write(item.image, `${prefix}-${item.id}.jpg`)

const kb = (bytes) => `${Math.round(bytes / 1024)} КБ`
const fmt = (point) => (point ? `${Math.round(point.x)},${Math.round(point.y)}` : '—')

const tiles = results
  .map(
    (item) => `
  <figure class="tile">
    <img src="data:image/jpeg;base64,${item.image.split(',')[1]}" alt="${item.id}">
    <figcaption>
      <span class="num">${item.id.toUpperCase()} · ${item.kind === 'quad' ? 'четырёхугольник' : item.kind === 'rect' ? 'прямоугольник' : 'не найдено'}</span>
      <span class="name">${item.title}</span>
      <span class="meta">площадь ${Math.round(item.areaShare * 100)}% · контуров ${item.contours} · ${Math.round(item.elapsed)} мс<br>
        TL ${fmt(item.corners?.tl)} · TR ${fmt(item.corners?.tr)} · BR ${fmt(item.corners?.br)} · BL ${fmt(item.corners?.bl)}</span>
    </figcaption>
  </figure>`,
  )
  .join('\n')

const html = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:28px 30px 34px; background:#eff1e8; color:#1b1f1c; font:14px/1.5 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 4px; font-size:20px; font-weight:680 }
  p.sub { margin:0 0 18px; color:#5b625c; font-size:13px }
  .grid { display:grid; grid-template-columns:repeat(4,1fr); gap:14px }
  .tile { margin:0; background:#fff; border-radius:14px; padding:10px; display:flex; flex-direction:column; gap:7px }
  .tile img { width:100%; border-radius:8px; display:block; background:#0b0f0c; max-height:260px; object-fit:contain }
  .num { font-size:10.5px; color:#9aa196; letter-spacing:.03em }
  .name { font-size:12px; font-weight:600; line-height:1.25 }
  .meta { font-size:11.5px; color:#5b625c; line-height:1.4 }
</style>
<h1>Детекция прямоугольника чека: варианты настроек</h1>
<p class="sub">${path.basename(source)} · ${results.length} наборов параметров · бирюзовый контур — найден четырёхугольник, жёлтый — четырёхугольник не собрался, показан минимальный прямоугольник.</p>
<div class="grid">
${tiles}
</div>`

const sheet = await browser.newPage({ viewport: { width: 1320, height: 1000 }, deviceScaleFactor: 2 })
await sheet.setContent(html, { waitUntil: 'networkidle' })
await sheet.screenshot({ path: path.join(out, `${prefix}-variants.png`), fullPage: true })
await browser.close()

for (const item of results) {
  console.log(
    `${item.id.toUpperCase()} ${item.kind.padEnd(4)} площадь ${String(Math.round(item.areaShare * 100)).padStart(3)}% ` +
      `контуров ${String(item.contours).padStart(3)} ${Math.round(item.elapsed).toString().padStart(3)} мс ` +
      `TL ${fmt(item.corners?.tl)}`,
  )
}
console.log(`лист: ${path.join(out, `${prefix}-variants.png`)}`)
