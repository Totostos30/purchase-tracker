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
