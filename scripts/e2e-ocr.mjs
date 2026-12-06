/**
 * Проверка облачного OCR и разбора чека.
 * Ответ OCR.space подменяется моком: тест не зависит от лимитов демо-ключа
 * и проверяет наш код — запрос, разбор, экран проверки и сохранение.
 */
import { chromium } from '@playwright/test'

const base = process.env.URL ?? 'http://127.0.0.1:5179'

// Так выглядит ответ OCR.space на синтетический чек:
// сначала названия, потом «qty × price», потом суммы и итоги.
const OCR_TEXT = `ПЯТЁРОЧКА
Магазин у дома
Молоко 3,2%
Хлеб Бородинский
Сыр Гауда
ИТОГ
БЕЗНАЛИЧНЫМИ
21.07.24 17:52
ФН 7282440500175219
ФД 153269
ФПД 2250915181
1.000 × 89,90
1.000 × 45,50
0.350 × 499,00
89,90
45,50
174,65
310,05
310,05`

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
})

let cloudCalls = 0
await context.route('**/api.ocr.space/**', (route) => {
  cloudCalls += 1
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ParsedResults: [{ ParsedText: OCR_TEXT }], IsErroredOnProcessing: false }),
  })
})

const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e.message)))

await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
await page.getByRole('dialog').getByRole('button', { name: /Скан чека/ }).click()
await page.waitForTimeout(400)
// Явно выбираем облачный движок — проверяем переключатель
await page.getByRole('dialog').getByRole('button', { name: 'Облако' }).click()
await page.waitForTimeout(300)
await page.getByRole('dialog').locator('input[type=file]').first().setInputFiles('samples/synthetic/simple-receipt.png')

const review = page.getByRole('dialog', { name: /Проверьте чек|Чек по QR/ })
let opened = true
try {
  await review.waitFor({ state: 'visible', timeout: 30000 })
} catch {
  opened = false
}
check('экран проверки чека открылся', opened)

if (opened) {
  await page.waitForTimeout(300)
  const total = await review.locator('input').first().inputValue()
  check('итог распознан как 310,05', total.replace(/\s/g, '') === '310,05', total)

  const text = await review.innerText()
  const placeValue = await review.getByPlaceholder('Пятёрочка, Магнит…').inputValue()
  check('магазин распознан', placeValue.includes('Пятёрочка'), placeValue)
  check('позиции распознаны с названиями', /Молоко/i.test(text) && /Хлеб/i.test(text) && /Сыр/i.test(text))
  check('цена и количество позиции видны', /499/.test(text) && /0,35/.test(text), text.replace(/\s+/g, ' ').slice(-90))

  await review.getByRole('button', { name: /Сохранить покупку/ }).click()
  await page.waitForTimeout(1000)

  const saved = await page.evaluate(async () => {
    const req = indexedDB.open('purchase-tracker')
    const db = await new Promise((res) => {
      req.onsuccess = () => res(req.result)
    })
    const entries = db.transaction('entries').objectStore('entries')
    const all = await new Promise((res) => {
      const r = entries.getAll()
      r.onsuccess = () => res(r.result)
    })
    const items = db.transaction('receiptItems').objectStore('receiptItems')
    const allItems = await new Promise((res) => {
      const r = items.getAll()
      r.onsuccess = () => res(r.result)
    })
    return {
      receipts: all.filter((e) => e.source === 'receipt').map((e) => e.amountCents),
      items: allItems.length,
    }
  })
  check('покупка из OCR сохранена один раз', saved.receipts.filter((c) => c === 31005).length === 1, JSON.stringify(saved.receipts))
  check('позиции чека сохранены', saved.items >= 3, `позиций: ${saved.items}`)
}

check('облако действительно вызвано', cloudCalls >= 1, `запросов: ${cloudCalls}`)

check('нет ошибок на странице', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'OCR и разбор чека работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
