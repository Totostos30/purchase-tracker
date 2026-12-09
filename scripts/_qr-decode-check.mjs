import QRCode from 'qrcode'
import { chromium } from '@playwright/test'

const QR_STRING = 't=20260115T1430&s=1250.00&fn=9999078900012345&i=12345&fp=1234567890&n=1'
const png = await QRCode.toBuffer(QR_STRING, { margin: 2, width: 600 })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
page.on('console', (message) => console.log('console:', message.text().slice(0, 200)))
page.on('pageerror', (error) => console.log('pageerror:', String(error).slice(0, 300)))

await page.goto('http://127.0.0.1:5179/?dev=1#/', { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
})

/* Прямая проверка декодера в браузере */
const decoded = await page.evaluate(async (base64) => {
  const module = await import('/src/features/receipts/qrImage.ts')
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'image/png' })
  try {
    const result = await module.scanQrImage(blob)
    return { ok: true, result }
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}, png.toString('base64'))

console.log('декодер:', JSON.stringify(decoded).slice(0, 500))
await browser.close()
