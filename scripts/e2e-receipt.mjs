/**
 * Проверка распознавания чека на реальном фото из samples/receipts:
 * QR → сумма и дата → сохранение покупки.
 * Запуск: node scripts/e2e-receipt.mjs
 */
import { chromium } from '@playwright/test'
import { seedViaUi } from './lib/seed.mjs'

const base = process.env.URL ?? 'http://127.0.0.1:5179'
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
})
// Блокируем CDN: проверяем, что QR читается локальным wasm (офлайн-готовность)
await context.route(/(jsdelivr|unpkg|cdn)/i, (route) => route.abort())
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e.message)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

await seedViaUi(page, base)
await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)

await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
await page.getByRole('dialog').getByRole('button', { name: /Скан чека/ }).click()
await page.waitForTimeout(500)

const scanDialog = page.getByRole('dialog')
check('экран сканирования открылся', (await scanDialog.getByText(/Сфотографировать чек/).count()) > 0)

const input = scanDialog.locator('input[type=file]').first()
await input.setInputFiles('samples/receipts/paterochka-2-pikabu.jpg')

// Ждём экран проверки чека
const review = page.getByRole('dialog', { name: /Чек по QR|Проверьте чек/ })
await review.waitFor({ state: 'visible', timeout: 60000 })
await page.waitForTimeout(500)

const totalValue = await review.locator('input[inputmode="decimal"]').first().inputValue()
check('сумма из QR подставлена', totalValue.replace(/[\s\u00a0]/g, '') === '1165,08', totalValue)

const body = await review.innerText()
check('видна пометка про QR', body.includes('QR') || body.includes('ФН'), body.replace(/\s+/g, ' ').slice(0, 80))

await review.getByRole('button', { name: /Сохранить покупку/ }).click()
await page.waitForTimeout(1000)

const saved = await page.evaluate(async () => {
  const req = indexedDB.open('purchase-tracker')
  const db = await new Promise((res) => { req.onsuccess = () => res(req.result) })
  const entries = db.transaction('entries').objectStore('entries')
  const all = await new Promise((res) => { const r = entries.getAll(); r.onsuccess = () => res(r.result) })
  const receipts = db.transaction('receipts').objectStore('receipts')
  const allReceipts = await new Promise((res) => { const r = receipts.getAll(); r.onsuccess = () => res(r.result) })
  return {
    entry: all.find((e) => e.source === 'qr'),
    receipts: allReceipts.length,
  }
})
check('покупка сохранена с источником qr', saved.entry?.amountCents === 116508, JSON.stringify(saved.entry?.amountCents))
check('чек привязан к покупке', saved.receipts > 0, String(saved.receipts))
check('дата чека из QR', saved.entry?.date === '2024-07-21', saved.entry?.date)

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Распознавание чека работает' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
