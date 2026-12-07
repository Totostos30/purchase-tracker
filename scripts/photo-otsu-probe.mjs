/**
 * Эксперимент: отделяет ли Otsu + компоненты связности бумагу от фона.
 * node scripts/photo-otsu-probe.mjs <файл>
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

  const SIDE = 900
  const k = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * k)
  const h = Math.round(bitmap.height * k)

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

  // Otsu
  const hist = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++
  const total = gray.length
  let sumAll = 0
  for (let v = 0; v < 256; v++) sumAll += v * hist[v]
  let sumB = 0
  let wB = 0
  let best = 0
  let bestVar = -1
  for (let v = 0; v < 256; v++) {
    wB += hist[v]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += v * hist[v]
    const mB = sumB / wB
    const mF = (sumAll - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > bestVar) {
      bestVar = between
      best = v
    }
  }

  // Маска «светлое» (бумага) и крупнейшая компонента
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < gray.length; i++) mask[i] = gray[i] > best ? 1 : 0

  const labels = new Int32Array(w * h).fill(-1)
  const stack = new Int32Array(w * h)
  let bestArea = 0
  let bestBox = null
  let label = 0

  for (let start = 0; start < mask.length; start++) {
    if (mask[start] === 0 || labels[start] !== -1) continue
    let top = 0
    stack[top++] = start
    labels[start] = label
    let area = 0
    let minX = w
    let maxX = -1
    let minY = h
    let maxY = -1

    while (top > 0) {
      const index = stack[--top]
      const x = index % w
      const y = (index - x) / w
      area++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y

      if (x > 0 && mask[index - 1] && labels[index - 1] === -1) {
        labels[index - 1] = label
        stack[top++] = index - 1
      }
      if (x < w - 1 && mask[index + 1] && labels[index + 1] === -1) {
        labels[index + 1] = label
        stack[top++] = index + 1
      }
      if (y > 0 && mask[index - w] && labels[index - w] === -1) {
        labels[index - w] = label
        stack[top++] = index - w
      }
      if (y < h - 1 && mask[index + w] && labels[index + w] === -1) {
        labels[index + w] = label
        stack[top++] = index + w
      }
    }

    if (area > bestArea) {
      bestArea = area
      bestBox = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
    }
    label++
  }

  const brightShare = mask.reduce((acc, value) => acc + value, 0) / mask.length
  const boxShare = bestBox ? (bestBox.w * bestBox.h) / (w * h) : 0
  const fillRatio = bestBox ? bestArea / (bestBox.w * bestBox.h) : 0

  return {
    size: { w, h },
    otsu: best,
    brightShare: Math.round(brightShare * 100) / 100,
    components: label,
    largest: bestBox,
    largestArea: bestArea,
    boxShare: Math.round(boxShare * 100) / 100,
    fillRatio: Math.round(fillRatio * 100) / 100,
  }
}, { base64 })

console.log(JSON.stringify(report, null, 1))
await browser.close()
