/**
 * Проверка распознавания чека через ИИ (anymodel.org): ответ модели подменяется
 * моком, поэтому тест не зависит от ключа и лимитов и проверяет наш код —
 * запрос, разбор JSON, экран проверки и сохранение.
 */
import { chromium } from '@playwright/test'

const base = process.env.URL ?? 'http://127.0.0.1:5179'

// Так выглядит JSON-ответ модели на синтетический чек:
// сначала названия, потом «qty × price», потом суммы и итоги.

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


let aiCalls = 0
// Ключ и модель задаём прямо в браузере: тест не зависит от .env.local
await context.addInitScript(() => {
  localStorage.setItem('pt.aiKey', 'test-key')
  localStorage.setItem('pt.aiModel', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning')
})

await context.route('**/anymodel.org/v1/chat/completions', (route) => {
  aiCalls += 1
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              date: '2024-07-21',
              total: 310.05,
              items: [
                { name: 'Молоко 3,2%', qty: 1, price: 89.9, sum: 89.9 },
                { name: 'Хлеб Бородинский', qty: 1, price: 45.5, sum: 45.5 },
                { name: 'Сыр Гауда', qty: 0.35, price: 499, sum: 174.65 },
              ],
            }),
          },
        },
      ],
    }),
  })
})

const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e.message)))

await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
await page.getByRole('dialog').getByRole('button', { name: /Сканировать чек/ }).click()
await page.waitForTimeout(400)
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
  check('позиции распознаны с названиями', /Молоко/i.test(text) && /Хлеб/i.test(text) && /Сыр/i.test(text))
  check('цена и количество позиции видны', /499/.test(text) && /0,35/.test(text), text.replace(/\s+/g, ' ').slice(-90))
  check('сверка с итогом чека показана', /в чеке/i.test(text) && /310,05/.test(text), text.replace(/\s+/g, ' ').slice(0, 120))

  // У каждой позиции — свой выбор «с кем делим», без «поделить всё»
  check(
    'старого деления 1–4 больше нет',
    (await review.getByRole('button', { name: /поделить на/i }).count()) === 0,
  )
  check(
    'у каждой позиции есть строка «Делим»',
    (await review.getByText('Делим:').count()) >= 3,
  )

  // Добавляем человека в семью и проверяем, что доля выбирается на позицию
  await page.evaluate(async () => {
    await window.__addFamilyMember?.('Аня')
  })
  await page.waitForTimeout(600)
  const anyaButtons = review.getByRole('button', { name: 'Аня', exact: true })
  check('человек появился у каждой позиции', (await anyaButtons.count()) === 3, String(await anyaButtons.count()))
  await anyaButtons.first().click()
  await page.waitForTimeout(300)
  check('позиция ушла в долг человеку', /в долг/i.test(await review.innerText()))
  await anyaButtons.first().click()
  await page.waitForTimeout(300)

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

check('ИИ действительно вызван', aiCalls >= 1, `запросов: ${aiCalls}`)

check('нет ошибок на странице', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'ИИ распознаёт чек' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
