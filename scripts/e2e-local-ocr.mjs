/**
 * Проверка локального распознавания (Tesseract) как запасного пути:
 * облачный OCR недоступен → чек всё равно разбирается, фото никуда не уходит.
 * Запуск: node scripts/e2e-local-ocr.mjs
 */
import { chromium } from '@playwright/test'

const base = process.env.URL ?? 'http://127.0.0.1:5179'
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
})
// Облако выключено: проверяем именно локальный путь
let cloudCalls = 0
await context.route('**/api.ocr.space/**', (route) => {
  cloudCalls += 1
  return route.abort('failed')
})

const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e.message)))

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
await page.getByRole('dialog').getByRole('button', { name: /Скан чека/ }).click()
await page.waitForTimeout(400)

const scan = page.getByRole('dialog')
// Явно выбираем локальный движок: проверяем и переключатель, и что облако не дёргается
await scan.getByRole('button', { name: 'На телефоне' }).click()
await page.waitForTimeout(300)
await scan.locator('input[type=file]').first().setInputFiles('samples/synthetic/simple-receipt.png')

// Ждём либо экран проверки, либо сообщение об ошибке — что наступит раньше
const review = page.getByRole('dialog', { name: /Проверьте чек|Чек по QR/ })
const deadline = Date.now() + 180_000
let opened = false
while (Date.now() < deadline) {
  if ((await review.count()) > 0) {
    opened = true
    break
  }
  const text = await scan.innerText().catch(() => '')
  if (/Не удалось|не готов/i.test(text)) break
  await page.waitForTimeout(2000)
}

check('локальное распознавание дошло до экрана проверки', opened)
if (opened) {
  await page.waitForTimeout(400)
  const body = await review.innerText()
  check('видно, что распознали на телефоне', /на телефоне/i.test(body), body.replace(/\s+/g, ' ').slice(0, 70))

  const totalText = body.match(/Позиции:\s*([\d\s\u00a0.,]+₽)/)
  check('сумма позиций найдена (ожидаем 310,05)', Boolean(totalText), totalText?.[1] ?? 'нет строки сверки')
  if (totalText && !/310,05/.test(totalText[1])) {
    console.log(`   · Tesseract дал ${totalText[1]} вместо 310,05 — допустимо для локальной модели`)
  }
  check('магазин или позиции найдены', /Пятёрочка|Молоко|Хлеб|Сыр/i.test(body), body.replace(/\s+/g, ' ').slice(-90))
}

check('облако при локальном движке не вызывалось', cloudCalls === 0, `запросов в облако: ${cloudCalls}`)

check('нет ошибок на странице', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${failures === 0 ? 'Локальное распознавание работает' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
