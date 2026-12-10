/**
 * Валюта: переключение в настройках меняет символ в истории и сохраняется.
 *
 * node scripts/e2e-currency.mjs
 */
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))

await page.goto(`${BASE}/?dev=1#/settings`, { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
  await window.__seedDemo?.()
  localStorage.removeItem('pt.currency')
})
await page.waitForTimeout(600)

/* В настройках выбираем доллар */
await page.getByRole('button', { name: 'USD' }).click()
await page.waitForTimeout(400)
check('валюта сохранена', (await page.evaluate(() => localStorage.getItem('pt.currency'))) === 'USD')

/* Плашки валют — один ряд с горизонтальной прокруткой */
const usdHandle = await page.getByRole('button', { name: 'Доллар (USD)', exact: true }).first().elementHandle()
const row = await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find(
    (el) => el.getAttribute('aria-label') === 'Доллар (USD)',
  )
  const list = button?.closest('ul')
  const scroller = list?.parentElement
  if (!list || !scroller) return null
  const tops = new Set(
    [...list.querySelectorAll('button')].map((el) => Math.round(el.getBoundingClientRect().top)),
  )
  return {
    rows: tops.size,
    scrollWidth: scroller.scrollWidth,
    clientWidth: scroller.clientWidth,
    scrollLeft: scroller.scrollLeft,
  }
})
check('валюты стоят в одну строку', row?.rows === 1, JSON.stringify(row))
check('ряд валют прокручивается вбок', Boolean(row && row.scrollWidth > row.clientWidth + 1), String(row?.scrollWidth))

/* Колесо мыши крутит ряд вбок, а не страницу */
if (usdHandle) {
  const box = await usdHandle.boundingBox()
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 220)
    await page.waitForTimeout(300)
  }
}
const afterWheel = await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find(
    (el) => el.getAttribute('aria-label') === 'Доллар (USD)',
  )
  return button?.closest('ul')?.parentElement?.scrollLeft ?? 0
})
check('колесо мыши листает ряд валют вбок', afterWheel > 0, `scrollLeft=${afterWheel}`)

/* История показывает символ доллара */
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const historyText = await page.evaluate(() => document.querySelector('main')?.innerText ?? '')
check('в истории символ $', historyText.includes('$'), historyText.slice(0, 90))
check('рублёвого символа нет', !historyText.includes('₽'))

/* Переживает перезагрузку */
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const afterReload = await page.evaluate(() => document.querySelector('main')?.innerText ?? '')
check('после перезагрузки валюта та же', afterReload.includes('$'))

/* Возвращаем рубль */
await page.goto(`${BASE}/#/settings`, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'RUB' }).click()
await page.waitForTimeout(300)
check('вернули рубль', (await page.evaluate(() => localStorage.getItem('pt.currency'))) === 'RUB')

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Валюта работает' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
