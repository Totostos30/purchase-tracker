/** Рендерит PNG-иконки приложения из public/icon.svg (PWA + APK). */
import { chromium } from '@playwright/test'
import { readFile, mkdir } from 'node:fs/promises'

const svg = await readFile('public/icon.svg', 'utf8')
const browser = await chromium.launch()

const targets = [
  { file: 'public/icon-192.png', size: 192, scale: 1 },
  { file: 'public/icon-512.png', size: 512, scale: 1 },
  // maskable: логотип меньше, чтобы Android не обрезал края
  { file: 'public/icon-maskable-512.png', size: 512, scale: 0.78 },
]

await mkdir('public', { recursive: true })
const page = await browser.newPage()

for (const t of targets) {
  const scale = t.scale
  await page.setViewportSize({ width: t.size, height: t.size })
  await page.setContent(
    `<html><body style="margin:0;background:#0d5f5c;display:grid;place-items:center;width:${t.size}px;height:${t.size}px">
       <div style="width:${Math.round(t.size * scale)}px;height:${Math.round(t.size * scale)}px">${svg}</div>
     </body></html>`,
    { waitUntil: 'load' },
  )
  await page.screenshot({ path: t.file, omitBackground: false })
  console.log(`saved ${t.file} (${t.size}px, scale ${scale})`)
}

await browser.close()
