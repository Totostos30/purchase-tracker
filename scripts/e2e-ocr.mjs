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
  const text = await review.innerText()
  const placeValue = await review.getByPlaceholder('Пятёрочка, Магнит…').inputValue()
  check('магазин распознан', placeValue.includes('Пятёрочка'), placeValue)
  check('позиции распознаны с названиями', /Молоко/i.test(text) && /Хлеб/i.test(text) && /Сыр/i.test(text))
  check('цена и количество позиции видны', /499/.test(text) && /0,35/.test(text), text.replace(/\s+/g, ' ').slice(-90))
  check('сверка с итогом чека показана', /в чеке/i.test(text) && /310,05/.test(text), text.replace(/\s+/g, ' ').slice(0, 120))

  // три позиции → три группы кнопок «поделить на 1..4»
  const splitButtons = await review.getByRole('button', { name: /поделить на/i }).count()
  check('у каждой позиции есть выбор деления 1–4', splitButtons === 3 * 4, String(splitButtons))

  // делим весь чек на двоих — доля должна уменьшиться вдвое
  await review.getByRole('button', { name: 'Поделить все позиции на 2' }).click()
  await page.waitForTimeout(300)
  const splitText = await review.innerText()
  check('деление на 2 уменьшает сумму долей', /155,03/.test(splitText), splitText.replace(/\s+/g, ' ').slice(-60))
  await review.getByRole('button', { name: 'Поделить все позиции на 1' }).click()
  await page.waitForTimeout(250)

  // категория вручную: список открывается по нажатию на значок
  await review.getByRole('button', { name: /Категория позиции/ }).first().click()
  await page.waitForTimeout(300)
  const pickerOpened = (await review.getByRole('button', { name: /Кафе и доставка/ }).count()) > 0
  check('список категорий открывается', pickerOpened)
  if (pickerOpened) {
    await review.getByRole('button', { name: /Кафе и доставка/ }).first().click()
    await page.waitForTimeout(300)
    check('категория позиции применена', /Кафе и доставка/.test(await review.innerText()))
  }

  // вычеркнуть позицию (куплено другому человеку)
  await review.getByRole('button', { name: /Убрать из чека/ }).first().click()
  await page.waitForTimeout(300)
  const excludedText = await review.innerText()
  check('позицию можно вычеркнуть', /Сохранить 2 позиции/.test(excludedText), excludedText.replace(/\s+/g, ' ').slice(-70))
  await review.getByRole('button', { name: /Вернуть в чек/ }).first().click()
  await page.waitForTimeout(300)

  await review.getByRole('button', { name: /^Сохранить 3 позиции/ }).click()
  await page.waitForTimeout(1200)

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
    const receipts = db.transaction('receipts').objectStore('receipts')
    const allReceipts = await new Promise((res) => {
      const r = receipts.getAll()
      r.onsuccess = () => res(r.result)
    })
    return {
      entries: all.filter((e) => e.source === 'receipt').map((e) => ({ amount: e.amountCents, title: e.title, categoryId: e.categoryId })),
      items: allItems.length,
      receipts: allReceipts.length,
    }
  })
  check('сохранены отдельные записи на каждую позицию', saved.entries.length === 3, JSON.stringify(saved.entries.map((e) => e.title)))
  check('сумма записей равна итогу чека', saved.entries.reduce((s, e) => s + e.amount, 0) === 31005, String(saved.entries.reduce((s, e) => s + e.amount, 0)))
  check('позиции чека сохранены', saved.items === 3, `позиций: ${saved.items}`)
  check('чек один', saved.receipts === 1, String(saved.receipts))
  check('выбранная вручную категория сохранилась', saved.entries.some((e) => e.categoryId === 'exp-cafe'), JSON.stringify(saved.entries.map((e) => e.categoryId)))
}

check('облако действительно вызвано', cloudCalls >= 1, `запросов: ${cloudCalls}`)

check('нет ошибок на странице', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'OCR и разбор чека работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
