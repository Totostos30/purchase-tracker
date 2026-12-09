/**
 * Скан QR-кода чека: картинка → распознавание → форма покупки с суммой и датой.
 *
 * node scripts/e2e-qr.mjs
 */
import QRCode from 'qrcode'
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
const QR_STRING = 't=20260115T1430&s=1250.00&fn=9999078900012345&i=12345&fp=1234567890&n=1'

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const png = await QRCode.toBuffer(QR_STRING, { margin: 2, width: 600 })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))

await page.goto(`${BASE}/?dev=1#/`, { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
})

/* Открываем форму и из неё — экран сканирования */
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Сканировать чек' }).click()
await page.waitForTimeout(500)

check('поле QR есть в скане', (await page.getByTestId('receipt-qr-input').count()) > 0)

/* Подкладываем картинку с QR вместо камеры */
await page.getByTestId('receipt-qr-input').setInputFiles({
  name: 'qr.png',
  mimeType: 'image/png',
  buffer: png,
})
await page.waitForTimeout(900)

/* Должна открыться форма с суммой из чека */
const dialog = page.getByRole('dialog')
check('форма открылась после скана', (await dialog.count()) > 0)

if ((await dialog.count()) > 0) {
  const amount = await dialog.getByLabel('Сумма покупки').inputValue()
  check('сумма из QR подставлена', amount.replace(',', '.').startsWith('1250'), amount)

  const title = await dialog.getByPlaceholder('Молоко, обед, метро…').inputValue()
  check('название по умолчанию', title.includes('чек') || title.includes('Чек'), title)
}

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'QR-скан работает' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
