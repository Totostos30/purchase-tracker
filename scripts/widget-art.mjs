import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = '#111712'
const ACCENT = '#63D6CB'
const RECEIPT = 'M5 3.5H19V16l-3.5 1.6-3.5-1.6-3.5 1.6-3.5-1.6Z'
const CHECK = 'M9 10.4l2 2 4-4.4'
const MARK = { left: 5, top: 3.5, right: 19, bottom: 17.6 }

const INSET = 0.09
const OFFSET_Y = -0.04 // чуть вверх: лаунчер сажает виджет ниже сетки
const CORNER = 0.76
const ARM = 0.09

function widgetSvg(size, { withOffset = true } = {}) {
  const inner = size * (1 - INSET * 2)
  const pad = (size - inner) / 2
  const offsetY = withOffset ? size * OFFSET_Y : 0
  const margin = inner * 0.15
  const corner = inner * CORNER
  const arm = inner * ARM
  const span = inner * 0.52
  const scale = span / (MARK.right - MARK.left)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <g transform="translate(${pad} ${pad + offsetY})">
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

const browser = await chromium.launch()
async function render(svg, file, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
  await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`)
  await page.screenshot({ path: file, omitBackground: true })
  await page.close()
}

const res = path.join('android', 'app', 'src', 'main', 'res')

/* Иконка виджета на рабочем столе — с компенсацией сдвига */
for (const [density, size] of Object.entries({ mdpi: 56, hdpi: 84, xhdpi: 112, xxhdpi: 168, xxxhdpi: 224 })) {
  await render(widgetSvg(size), path.join(res, `drawable-${density}`, 'ic_widget_logo.png'), size)
}

/* Превью в списке виджетов — без компенсации, ровно по центру */
for (const [density, size] of Object.entries({ mdpi: 112, hdpi: 168, xhdpi: 224, xxhdpi: 336, xxxhdpi: 448 })) {
  await render(widgetSvg(size, { withOffset: false }), path.join(res, `drawable-${density}`, 'ic_widget_preview.png'), size)
}

await browser.close()
console.log('иконки виджета и превью перерисованы')
