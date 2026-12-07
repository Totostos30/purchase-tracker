/**
 * Почему обрезка не сработала: повторяет проверки detectContentBox с логами.
 * node scripts/photo-crop-debug.mjs "файл.jpg"
 */
import fs from 'node:fs'
import { chromium } from '@playwright/test'

const source = process.argv[2]
if (!source) {
  console.error('Укажите путь к фото')
  process.exit(1)
}

const base64 = fs.readFileSync(source).toString('base64')
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('http://127.0.0.1:5179/', { waitUntil: 'domcontentloaded' })

const report = await page.evaluate(async (payload) => {
  const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  const bitmap = await createImageBitmap(blob)

  const ANALYSIS_SIDE = 900
  const k = Math.min(1, ANALYSIS_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(32, Math.round(bitmap.width * k))
  const h = Math.max(32, Math.round(bitmap.height * k))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(bitmap, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data

  const gray = new Uint8Array(w * h)
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0
  }

  const bw = Math.max(2, Math.round(w * 0.06))
  const bh = Math.max(2, Math.round(h * 0.06))
  let sum = 0
  let sumSq = 0
  let count = 0
  for (let y = 0; y < h; y++) {
    const edgeRow = y < bh || y >= h - bh
    for (let x = 0; x < w; x++) {
      if (!edgeRow && x >= bw && x < w - bw) continue
      const v = gray[y * w + x]
      sum += v
      sumSq += v * v
      count++
    }
  }
  const mean = sum / count
  const std = Math.sqrt(Math.max(0, sumSq / count - mean * mean))
  const threshold = Math.min(64, Math.max(14, std * 2.2))

  const rows = new Uint32Array(h)
  const cols = new Uint32Array(w)
  let content = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (Math.abs(gray[y * w + x] - mean) > threshold) {
        rows[y]++
        cols[x]++
        content++
      }
    }
  }
  const total = w * h

  const pick = (profile, size) => {
    const min = Math.max(2, Math.round(size * 0.02))
    let first = -1
    let last = -1
    for (let i = 0; i < profile.length; i++) {
      if (profile[i] >= min) {
        if (first === -1) first = i
        last = i
      }
    }
    return first === -1 ? null : { first, last }
  }

  const rowSpan = pick(rows, w)
  const colSpan = pick(cols, h)
  if (!rowSpan || !colSpan) return { reason: 'не найдены строки/столбцы с содержимым', mean, threshold, contentShare: content / total, w, h }

  const isContent = (x, y) => Math.abs(gray[y * w + x] - mean) > threshold
  const edgeDensity = (box, side, band) => {
    let hits = 0
    let t = 0
    if (side === 'top' || side === 'bottom') {
      const y = side === 'top' ? box.y0 : box.y1
      for (let dy = 0; dy < band; dy++) {
        const yy = side === 'top' ? y + dy : y - dy
        if (yy < box.y0 || yy > box.y1) break
        for (let x = box.x0; x <= box.x1; x++) {
          if (isContent(x, yy)) hits++
          t++
        }
      }
    } else {
      const x = side === 'left' ? box.x0 : box.x1
      for (let dx = 0; dx < band; dx++) {
        const xx = side === 'left' ? x + dx : x - dx
        if (xx < box.x0 || xx > box.x1) break
        for (let y = box.y0; y <= box.y1; y++) {
          if (isContent(xx, y)) hits++
          t++
        }
      }
    }
    return t === 0 ? 1 : hits / t
  }

  const margin = Math.round(Math.max(w, h) * 0.02)
  const box = {
    x0: Math.max(0, colSpan.first - margin),
    y0: Math.max(0, rowSpan.first - margin),
    x1: Math.min(w - 1, colSpan.last + margin),
    y1: Math.min(h - 1, rowSpan.last + margin),
  }
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.02))
  const before = {
    top: edgeDensity(box, 'top', band),
    bottom: edgeDensity(box, 'bottom', band),
    left: edgeDensity(box, 'left', band),
    right: edgeDensity(box, 'right', band),
  }

  const boxW = box.x1 - box.x0 + 1
  const boxH = box.y1 - box.y0 + 1

  return {
    size: { w, h },
    mean: Math.round(mean),
    std: Math.round(std),
    threshold: Math.round(threshold),
    contentShare: content / total,
    box: { boxW, boxH, areaShare: (boxW * boxH) / total, wShare: boxW / w, hShare: boxH / h },
    edgeDensity: Object.fromEntries(Object.entries(before).map(([key, value]) => [key, Math.round(value * 100) / 100])),
  }
}, { base64 })

console.log(JSON.stringify(report, null, 1))
await browser.close()
