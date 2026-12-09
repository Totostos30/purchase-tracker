import QRCode from 'qrcode'
import { chromium } from '@playwright/test'

const QR_STRING = 't=20260115T1430&s=1250.00&fn=9999078900012345&i=12345&fp=1234567890&n=1'
const png = await QRCode.toBuffer(QR_STRING, { margin: 2, width: 600 })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
page.on('pageerror', (error) => console.log('pageerror:', String(error).slice(0, 200)))

await page.goto('http://127.0.0.1:5179/?dev=1#/', { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
})

await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
console.log('после плюса:', await page.evaluate(() => document.querySelector('[role="dialog"]')?.innerText?.slice(0, 80)))

await page.getByRole('button', { name: 'Сканировать чек' }).click()
await page.waitForTimeout(500)
console.log('в скане:', await page.evaluate(() => document.querySelector('[role="dialog"]')?.innerText?.slice(0, 120)))

await page.getByTestId('receipt-qr-input').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: png })
await page.waitForTimeout(1200)

console.log(
  'после скана:',
  await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')]
    return {
      count: dialogs.length,
      texts: dialogs.map((d) => d.innerText?.replace(/\s+/g, ' ').slice(0, 120)),
      amounts: [...document.querySelectorAll('input')].map((input) => input.value),
    }
  }),
)

await browser.close()
