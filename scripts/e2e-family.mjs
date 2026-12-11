/** Семья и доли: настройки, ручная покупка, долги, чек, возврат. */
import { createRequire } from 'node:module'
const require = createRequire('C:/Purchase_tracker/package.json')
const { chromium } = require('@playwright/test')

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})

let failures = 0
function check(name, ok, detail = '') {
  if (ok) console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failures += 1
    console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

async function dbAll(store) {
  return page.evaluate(async (name) => {
    const request = indexedDB.open('purchase-tracker')
    const database = await new Promise((resolve) => {
      request.onsuccess = () => resolve(request.result)
    })
    const rows = await new Promise((resolve) => {
      const r = database.transaction(name).objectStore(name).getAll()
      r.onsuccess = () => resolve(r.result)
    })
    database.close()
    return rows
  }, store)
}

await page.goto(`${BASE}/?dev=1#/settings`, { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
})
await page.waitForTimeout(500)

// 1. Семья в настройках
const familyRow = page.getByRole('button', { name: /^Семья/ })
check('в настройках есть строка «Семья»', (await familyRow.count()) === 1)
await familyRow.click()
await page.waitForTimeout(500)
const familySheet = page.getByRole('dialog', { name: 'Семья', exact: true })
check('шит «Семья» открылся', (await familySheet.count()) === 1)

for (const name of ['Аня', 'Петя']) {
  await familySheet.getByLabel('Имя нового члена семьи').fill(name)
  await familySheet.getByRole('button', { name: 'Добавить' }).click()
  await page.waitForTimeout(250)
}
check(
  'оба человека добавлены',
  (await familySheet.getByRole('button', { name: /Переименовать:/ }).count()) === 2,
)
await familySheet.getByRole('button', { name: 'Закрыть' }).click()
await page.waitForTimeout(400)
check(
  'счётчик семьи обновился',
  /Семья\s*Всего: 2/.test(await page.locator('main').innerText()),
)

// 2. Ручная покупка на троих
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(500)
const dialog = page.getByRole('dialog')
await dialog.getByLabel('Сумма покупки').fill('900')
await dialog.getByPlaceholder('Молоко, обед, метро…').fill('Общий ужин')
await dialog.getByRole('button', { name: 'Аня', exact: true }).click()
await dialog.getByRole('button', { name: 'Петя', exact: true }).click()
await page.waitForTimeout(300)
check('форма показывает мою долю', /Ваша доля: 300/.test(await dialog.innerText()))
await dialog.getByRole('button', { name: /^Добавить/ }).click()
await page.waitForTimeout(900)

const entries = await dbAll('entries')
const shares = await dbAll('familyShares')
const loans = await dbAll('loans')
const dinner = entries.find((entry) => entry.title === 'Общий ужин')
check('в расходы ушла только моя доля', dinner?.amountCents === 30000 && dinner?.familyTotalCents === 90000)
check('доли записаны двоим', shares.length === 2 && shares.every((share) => share.amountCents === 30000))
check(
  'долги с пометкой семьи',
  loans.length === 2 && loans.every((loan) => loan.source === 'family' && loan.principalCents === 30000),
)

// 3. Долги: детализация и полный возврат
await page.goto(`${BASE}/#/money`, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.getByRole('tab', { name: 'Долги' }).click()
await page.waitForTimeout(600)
let debtText = await page.locator('main').innerText()
check('в «Мне должны» есть семья', debtText.includes('Семья') && debtText.includes('Аня'))
const why = page.getByRole('button', { name: /За что:/ }).first()
check('есть раскрытие «За что»', (await why.count()) === 1)
await why.click()
await page.waitForTimeout(300)
debtText = await page.locator('main').innerText()
check('видно, за какую покупку долг', debtText.includes('Общий ужин'))

await page.getByRole('button', { name: 'Вернуть весь долг' }).first().click()
await page.waitForTimeout(500)
const repayDialog = page.getByRole('dialog', { name: 'Вернуть долг' })
check('долг закрывается только целиком', (await repayDialog.innerText()).includes('только целиком'))
await repayDialog.getByRole('button', { name: 'Вернуть весь долг' }).click()
await page.waitForTimeout(900)
debtText = await page.locator('main').innerText()
check('после возврата остался один человек', /Мне должны\s*1 долг/.test(debtText), debtText.replace(/\s+/g, ' ').slice(0, 80))
check(
  'возврат записан как операция',
  (await dbAll('entries')).some((entry) => entry.kind === 'loan_out_back' && entry.amountCents === 30000),
)

// 4. Чек: доля на конкретную позицию
await page.goto(`${BASE}/?dev=1#/`, { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__seedReceiptDraft?.()
})
await page.waitForTimeout(700)
const review = page.getByRole('dialog', { name: 'Проверьте чек' })
check('экран проверки открылся', (await review.count()) === 1)
check(
  'старого деления 1–4 нет',
  (await review.getByRole('button', { name: /поделить на/i }).count()) === 0,
)
const anya = review.getByRole('button', { name: 'Аня', exact: true })
check('у позиций есть выбор людей', (await anya.count()) === 2)
await anya.first().click()
await page.waitForTimeout(300)
check('итог показывает долг семье', /в долг:/.test(await review.innerText()))
await review.getByRole('button', { name: /^Сохранить/ }).last().click()
await page.waitForTimeout(900)

const receiptEntries = (await dbAll('entries')).filter((entry) => entry.source === 'receipt')
const receiptShares = await dbAll('familyShares')
check(
  'позиция чека сохранилась как моя доля',
  receiptEntries.some((entry) => entry.familyTotalCents === 5000 && entry.amountCents === 2500),
)
check('доля с чека ушла в долг', receiptShares.some((share) => share.amountCents === 2500))

// 5. Сброс: семья очищается тотально
await page.goto(`${BASE}/?dev=1#/settings`, { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
})
await page.waitForTimeout(400)
check('после очистки семьи нет', (await dbAll('familyMembers')).length === 0)

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Семья и доли работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
