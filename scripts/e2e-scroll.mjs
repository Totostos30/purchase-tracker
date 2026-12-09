/**
 * Проверка прокрутки истории: шит не сбрасывает позицию, кнопка «Наверх» работает.
 *
 * node scripts/e2e-scroll.mjs
 */
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))

await page.goto(`${BASE}/?dev=1#/`, { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
  await window.__seedDemo?.()
})
// Метрики высоты ленты: истории нужно много строк
await page.waitForTimeout(600)

const scrollTo = async (y) => {
  await page.evaluate((value) => window.scrollTo(0, value), y)
  await page.waitForTimeout(150)
}

await scrollTo(1200)
const before = await page.evaluate(() => window.scrollY)
check('лента прокрутилась', before > 900, `scrollY=${before}`)

/* Кнопка «Наверх» */
const button = page.getByRole('button', { name: 'Наверх' })
check('кнопка «Наверх» видна при прокрутке', await button.isVisible())

/* Открываем видимую покупку — шит; закрываем — позиция должна сохраниться */
const rowBox = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('li button')]
  const visible = buttons.find((button) => {
    const rect = button.getBoundingClientRect()
    return rect.top > 120 && rect.bottom < window.innerHeight - 120 && /−/.test(button.textContent ?? '')
  })
  if (!visible) return null
  const rect = visible.getBoundingClientRect()
  return { x: rect.x + 40, y: rect.top + rect.height / 2 }
})
check('нашлась видимая строка', Boolean(rowBox))
await page.mouse.click(rowBox.x, rowBox.y)
await page.waitForTimeout(600)
const sheetOpen = (await page.getByRole('dialog').count()) > 0
check('шит открылся', sheetOpen)

await page.keyboard.press('Escape')
await page.waitForTimeout(500)
const afterSheet = await page.evaluate(() => window.scrollY)
check('после закрытия шита позиция сохранилась', Math.abs(afterSheet - before) < 60, `${before} → ${afterSheet}`)

/* Кнопка возвращает наверх */
await button.click()
await page.waitForTimeout(800)
const afterTop = await page.evaluate(() => window.scrollY)
check('кнопка «Наверх» вернула ленту', afterTop < 80, `scrollY=${afterTop}`)

/* Переход в другое меню и обратно — лента сверху */
await scrollTo(1000)
await page.getByRole('button', { name: /Ещё/ }).click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: /История/ }).click()
await page.waitForTimeout(500)
const afterNav = await page.evaluate(() => window.scrollY)
check('возврат в историю открывает ленту сверху', afterNav < 80, `scrollY=${afterNav}`)

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Прокрутка истории в порядке' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
