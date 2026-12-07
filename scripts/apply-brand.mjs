/**
 * Ставит новую марку «чек с галочкой» во все места приложения:
 * иконки Android (включая адаптивную), виджет, сплэш, PWA-иконки.
 *
 * Запуск: node scripts/apply-brand.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = '#111712'
const ACCENT = '#63D6CB'
const RECEIPT = 'M5 3.5H19V16l-3.5 1.6-3.5-1.6-3.5 1.6-3.5-1.6Z'
const CHECK = 'M9 10.4l2 2 4-4.4'
const MARK = { left: 5, top: 3.5, right: 19, bottom: 17.6 }
const DX = (24 - (MARK.right - MARK.left)) / 2 - MARK.left
const DY = (24 - (MARK.bottom - MARK.top)) / 2 - MARK.top

const res = path.join('android', 'app', 'src', 'main', 'res')

/** Марка на прозрачном фоне, размер задаётся в px */
function markSvg(size, { color = ACCENT, stroke = 2.2 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}">
    <g transform="translate(${DX} ${DY})" fill="none" stroke="${color}" stroke-width="${stroke}"
       stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
  </svg>`
}

/** Плитка приложения: скруглённый квадрат с маркой, padding — доля от размера */
function appIconSvg(size, { tile = BASE, mark = ACCENT, radius = 22, padding = 0.1, zoom = 1.22 } = {}) {
  const inner = size * (1 - padding * 2)
  const offset = (size - inner) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" rx="${Math.round((size * radius) / 100)}" fill="${tile}"/>
    <g transform="translate(${offset} ${offset}) scale(${inner / 24}) translate(12 12) scale(${zoom}) translate(-12 -12) translate(${DX} ${DY})"
       fill="none" stroke="${mark}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
  </svg>`
}

/** Иконка для виджета: плитка на всю клетку, марка крупнее */
function widgetIconSvg(size) {
  /*
   * Клетка виджета на рабочем столе больше клетки иконки, поэтому рисуем плитку
   * с прозрачными полями: визуально виджет совпадает с обычными иконками.
   */
  const inner = size * (1 - 0.09 * 2)
  const pad = (size - inner) / 2
  const margin = inner * 0.15
  const corner = inner * 0.76
  const arm = inner * 0.09
  const span = inner * 0.52
  const scale = span / (MARK.right - MARK.left)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <g transform="translate(${pad} ${pad})">
      <rect width="${inner}" height="${inner}" rx="${Math.round((inner * 22) / 100)}" fill="${BASE}"/>
      <g transform="translate(${margin} ${margin}) scale(${scale}) translate(${-MARK.left} ${-MARK.top})"
         fill="none" stroke="${ACCENT}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="${RECEIPT}"/>
        <path d="${CHECK}"/>
      </g>
      <g stroke-linecap="round">
        <path d="M${corner} ${corner - arm}v${arm * 2}M${corner - arm} ${corner}h${arm * 2}"
              stroke="${BASE}" stroke-width="${arm * 0.95}" fill="none"/>
        <path d="M${corner} ${corner - arm}v${arm * 2}M${corner - arm} ${corner}h${arm * 2}"
              stroke="${ACCENT}" stroke-width="${arm * 0.52}" fill="none"/>
      </g>
    </g>
  </svg>`
}

/** Сплэш: тёмный фон на весь экран и марка в центре */
function splashSvg(width, height, markSize) {
  const scale = markSize / 24
  const offsetX = (width - markSize) / 2
  const offsetY = (height - markSize) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="${BASE}"/>
    <g transform="translate(${offsetX} ${offsetY}) scale(${scale}) translate(${DX} ${DY})" fill="none"
       stroke="${ACCENT}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
  </svg>`
}

const browser = await chromium.launch()

async function render(svg, file, width, height, transparent = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  await page.setContent(`<body style="margin:0;background:${transparent ? 'transparent' : BASE}">${svg}</body>`)
  await page.screenshot({ path: file, omitBackground: transparent })
  await page.close()
  console.log('  →', file)
}

/* 1. Иконки запуска: legacy PNG + адаптивный foreground */
const DENSITIES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
for (const [density, size] of Object.entries(DENSITIES)) {
  const dir = path.join(res, `mipmap-${density}`)
  fs.mkdirSync(dir, { recursive: true })
  await render(appIconSvg(size), path.join(dir, 'ic_launcher.png'), size, size, true)
  await render(appIconSvg(size), path.join(dir, 'ic_launcher_round.png'), size, size, true)

  // Адаптивная иконка: холст 108dp, марка в безопасной зоне 66% (72dp)
  const adaptive = Math.round((size / 48) * 108)
  const markOnly = Math.round(adaptive * 0.56)
  const scale = markOnly / 24
  // Центр сетки 24 (точка 12,12) должен попасть в центр холста
  const center = adaptive / 2
  const fg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${adaptive} ${adaptive}" width="${adaptive}" height="${adaptive}">
    <g transform="translate(${center} ${center}) scale(${scale}) translate(-12 -12) translate(${DX} ${DY})"
       fill="none" stroke="${ACCENT}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
  </svg>`
  await render(fg, path.join(dir, 'ic_launcher_foreground.png'), adaptive, adaptive, true)
}

/* 2. Фон адаптивной иконки — тёмный, как у иконки */
fs.writeFileSync(
  path.join(res, 'values', 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${BASE}</color>
</resources>
`,
  'utf8',
)

/* 3. Логотип виджета */
for (const [density, size] of Object.entries({ mdpi: 56, hdpi: 84, xhdpi: 112, xxhdpi: 168, xxxhdpi: 224 })) {
  const dir = path.join(res, `drawable-${density}`)
  fs.mkdirSync(dir, { recursive: true })
  await render(widgetIconSvg(size), path.join(dir, 'ic_widget_logo.png'), size, size, true)
}

/* 4. Сплэш: портретный, альбомный и универсальный */
const SPLASHES = {
  'drawable': [1080, 1920],
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600],
  'drawable-port-xxxhdpi': [1280, 1920],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [800, 480],
  'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960],
  'drawable-land-xxxhdpi': [1920, 1280],
}
for (const [folder, [width, height]] of Object.entries(SPLASHES)) {
  const dir = path.join(res, folder)
  fs.mkdirSync(dir, { recursive: true })
  const markSize = Math.round(Math.min(width, height) * 0.28)
  await render(splashSvg(width, height, markSize), path.join(dir, 'splash.png'), width, height)
}

/* 5. PWA-иконки и favicon */
await render(appIconSvg(192, { padding: 0.12 }), 'public/icon-192.png', 192, 192)
await render(appIconSvg(512, { padding: 0.12 }), 'public/icon-512.png', 512, 512)
// Маскируемая иконка: безопасная зона 80%
await render(appIconSvg(512, { padding: 0.3 }), 'public/icon-maskable-512.png', 512, 512)

fs.writeFileSync(
  'public/icon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
    <rect width="512" height="512" rx="112" fill="${BASE}"/>
    <g transform="translate(72 72) scale(15.33) translate(${DX} ${DY})" fill="none" stroke="${ACCENT}"
       stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
  </svg>
`,
  'utf8',
)
console.log('  → public/icon.svg')

await browser.close()
console.log('иконки, виджет и сплэш обновлены')
