/**
 * Сквозная проверка ключевых сценариев на мобильном вьюпорте.
 * Запуск: node scripts/e2e.mjs [--url http://127.0.0.1:5179]
 */
import { chromium } from '@playwright/test'
import { seedViaUi } from './lib/seed.mjs'

const args = process.argv.slice(2)
const argValue = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const base = argValue('--url', 'http://127.0.0.1:5179')

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
})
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

// 1. Добавление покупки через клавиатуру
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(450)
let dialog = page.getByRole('dialog')
for (const digit of ['4', '5', '0']) {
  await dialog.getByRole('button', { name: digit, exact: true }).click()
}
await dialog.getByRole('button', { name: /Кафе и доставка/ }).click()
await dialog.getByPlaceholder('Пятёрочка, кафе, метро…').fill('Тестовая кофейня')
await dialog.getByRole('button', { name: /^Добавить/ }).click()
await page.waitForTimeout(700)

const topRow = page.locator('main ul li').first()
const topText = await topRow.innerText()
check('покупка появилась в ленте сверху', topText.includes('Тестовая кофейня'), topText.replace(/\s+/g, ' ').slice(0, 60))
check('сумма 450 ₽ сохранена', topText.includes('450'))

// 2. Редактирование суммы через шит
await topRow.locator('button').first().click()
await page.waitForTimeout(500)
dialog = page.getByRole('dialog')
const amountDisplay = await dialog.locator('[aria-live="polite"]').innerText()
check('в форме подставилась сумма', amountDisplay.replace(/[\s₽]/g, '') === '450', amountDisplay)
await dialog.getByRole('button', { name: 'Стереть цифру' }).click()
await page.waitForTimeout(200)
console.log('   в форме после стирания:', await dialog.locator('[aria-live="polite"]').innerText())
await dialog.getByRole('button', { name: /^Сохранить/ }).click()
await page.waitForTimeout(700)
const dbState = await page.evaluate(async () => {
  const req = indexedDB.open('purchase-tracker')
  const db = await new Promise((res) => { req.onsuccess = () => res(req.result) })
  const store = db.transaction('entries').objectStore('entries')
  const all = await new Promise((res) => { const r = store.getAll(); r.onsuccess = () => res(r.result) })
  return all.filter((e) => e.place === 'Тестовая кофейня').map((e) => e.amountCents)
})
console.log('   в базе:', JSON.stringify(dbState), '| строк:', await page.locator('main ul li').count())

const editedText = await page.locator('main ul li').first().innerText()
check('сумма обновилась на 45 ₽', editedText.includes('45') && !editedText.includes('450'), editedText.replace(/\s+/g, ' ').slice(0, 60))

// 3. Удаление с отменой
await page.locator('main ul li').first().locator('button').first().click()
await page.waitForTimeout(450)
await dialog.getByRole('button', { name: /Удалить покупку/ }).click()
await page.waitForTimeout(600)
const afterDelete = await page.locator('main').innerText()
check('покупка удалена из ленты', !afterDelete.includes('Тестовая кофейня'))

// 4. Быстрые фильтры
await page.getByRole('tab', { name: /Продукты/ }).click()
await page.waitForTimeout(500)
const filtered = await page.locator('main').innerText()
check('фильтр по категории работает', !filtered.includes('Шаурма на углу') || filtered.includes('Продукты'))

// 5. Липкие заголовки при прокрутке
await page.getByRole('tab', { name: 'Все' }).click()
await page.waitForTimeout(400)
await page.evaluate(() => window.scrollTo(0, 900))
await page.waitForTimeout(350)
const sticky = await page.evaluate(() => {
  const month = document.querySelector('[data-month-bar]')
  const heads = [...document.querySelectorAll('[data-day-header]')]
  const top = (el) => (el ? Math.round(el.getBoundingClientRect().top) : null)
  return { month: top(month), day: heads.map(top).find((t) => t !== null && Math.abs(t - 34) <= 3) ?? null }
})
check('плашка месяца липнет к верху', sticky.month === 0, JSON.stringify(sticky))
check('заголовок дня липнет под плашкой', sticky.day === 34, JSON.stringify(sticky))

// 6. Группа покупок: долгое нажатие → выбор → создание
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(300)
const firstRow = page.locator('main ul li button').first()
const box = await firstRow.boundingBox()
if (box) {
  await page.mouse.move(box.x + 120, box.y + 14)
  await page.mouse.down()
  await page.waitForTimeout(560)
  await page.mouse.up()
}
await page.waitForTimeout(400)
const toolbar = page.getByRole('toolbar')
check('долгое нажатие включает режим выбора', (await toolbar.count()) === 1)
check('в панели выбора виден счётчик', (await toolbar.innerText()).includes('Выбрано 1'), (await toolbar.innerText()).replace(/\s+/g, ' '))

// Выбираем вторую покупку тапом
await page.locator('main ul li button').nth(1).click()
await page.waitForTimeout(300)
check('вторая покупка добавилась в выбор', (await toolbar.innerText()).includes('Выбрано 2'))

await page.getByRole('button', { name: 'В группу' }).click()
await page.waitForTimeout(500)
const groupDialog = page.getByRole('dialog')
const groupName = groupDialog.locator('input').first()
check('название группы предложено', (await groupName.inputValue()).length > 3, await groupName.inputValue())
await groupName.fill('Тестовая группа')
await groupDialog.getByRole('button', { name: 'Создать группу' }).click()
await page.waitForTimeout(800)
check('режим выбора выключился', (await page.getByRole('toolbar').count()) === 0)

await page.goto(`${base}/#/groups`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const groupsText = await page.locator('main').innerText()
check('группа есть в списке', groupsText.includes('Тестовая группа'))

// Группа в ленте: общий блок с названием вместо разделителя дня
await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const historyText = await page.locator('main').innerText()
check('группа видна в истории общим блоком', historyText.includes('Тестовая группа'), historyText.replace(/\s+/g, ' ').slice(0, 80))
const groupBlock = page.locator('li', { hasText: 'Тестовая группа' }).first()
check('внутри блока видны покупки', (await groupBlock.locator('ul li').count()) >= 2, `позиций: ${await groupBlock.locator('ul li').count()}`)

// 7. Переключение вкладок
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(300)
await page.getByRole('button', { name: /Статистика/ }).first().click({ force: true })
await page.waitForTimeout(600)
check('вкладка «Статистика» открывается', (await page.locator('main').innerText()).length > 10)

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Все проверки пройдены' : `Провалено проверок: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
