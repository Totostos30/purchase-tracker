/**
 * Проверка поведения «запуск из виджета» на вебе.
 *
 * Нативный мост в браузере не подделать (Capacitor перезаписывает window.Capacitor),
 * поэтому используем дев-хук `?dev=1`: он вызывает тот же код, что и плагин AppLaunch —
 * помечает запуск виджетом и открывает форму покупки.
 *
 * Запуск: node scripts/e2e-widget.mjs
 */
import { chromium } from '@playwright/test'

const base = process.env.URL ?? 'http://127.0.0.1:5179'
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await context.newPage()

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const errors = []
page.on('pageerror', (error) => errors.push(String(error)))

await page.goto(`${base}/?dev=1#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)

const hasHook = await page.evaluate(() => typeof window.__openNewExpense === 'function')
check('дев-хук запуска из виджета доступен', hasHook)

if (hasHook) {
  await page.evaluate(() => window.__openNewExpense())
  await page.waitForTimeout(600)

  const dialog = page.getByRole('dialog')
  const opened = (await dialog.count()) > 0
  check('запуск из виджета открывает форму покупки', opened)

  if (opened) {
    const text = await dialog.first().innerText()
    check(
      'это форма новой покупки, а не история',
      /Новая покупка|Покупка/.test(text) && !/Это всё, что есть/.test(text),
      text.replace(/\s+/g, ' ').slice(0, 60),
    )

    await dialog.getByLabel('Сумма покупки').fill('250')
    await dialog.getByPlaceholder('Молоко, обед, метро…').fill('Виджет-тест')
    await dialog.getByRole('button', { name: /^Добавить/ }).click()
    await page.waitForTimeout(900)

    const saved = await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const request = indexedDB.open('purchase-tracker')
        request.onsuccess = () => resolve(request.result)
      })
      const entries = await new Promise((resolve) => {
        const r = db.transaction('entries').objectStore('entries').getAll()
        r.onsuccess = () => resolve(r.result)
      })
      db.close()
      return entries.filter((entry) => entry.title === 'Виджет-тест').map((entry) => entry.amountCents)
    })
    check('трата сохранилась в базу', saved.includes(25000), JSON.stringify(saved))

    const closed = (await page.getByRole('dialog').count()) === 0
    check('форма закрылась после сохранения', closed)
  }
}

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Виджет ведёт сразу в ввод траты' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
