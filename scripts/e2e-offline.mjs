/**
 * Проверка офлайна собранной PWA: приложение должно открываться без сети,
 * показывать данные и принимать новые покупки.
 * Нужен запущенный `npm run preview` (порт 4173).
 */
import { chromium } from '@playwright/test'

const base = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  serviceWorkers: 'allow',
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e.message)))

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

await page.goto(base, { waitUntil: 'networkidle' })
const swReady = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return false
  const reg = await navigator.serviceWorker.ready
  return Boolean(reg.active)
})
check('service worker активировался', swReady)

// Дожидаемся, пока SW возьмёт страницу под контроль
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller))
check('страница под контролем service worker', controlled)

// Добавим покупку до ухода в офлайн
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
const dialog = page.getByRole('dialog')
await dialog.getByLabel('Сумма покупки').fill('150')
await dialog.getByPlaceholder('Молоко, обед, метро…').fill('Офлайн-магазин')
await dialog.getByRole('button', { name: /^Добавить/ }).click()
await page.waitForTimeout(800)

// Локального распознавания больше нет: офлайн проверяем только данные и интерфейс
await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)

// ─── Уходим в офлайн ─────────────────────────────────────────────────────
await context.setOffline(true)
await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})
await page.waitForTimeout(2000)

const offlineText = await page.locator('main').innerText().catch(() => '')
check('страница открылась офлайн', offlineText.length > 20, offlineText.replace(/\s+/g, ' ').slice(0, 60))
check('записи доступны офлайн', offlineText.includes('Офлайн-магазин'), offlineText.replace(/\s+/g, ' ').slice(0, 80))

// Новая покупка без сети
const fabVisible = await page.getByRole('button', { name: 'Добавить покупку' }).isVisible().catch(() => false)
check('кнопка добавления работает офлайн', fabVisible)
if (fabVisible) {
  await page.getByRole('button', { name: 'Добавить покупку' }).click()
  await page.waitForTimeout(400)
  const d = page.getByRole('dialog')
  await d.getByLabel('Сумма покупки').fill('25')
  await d.getByPlaceholder('Молоко, обед, метро…').fill('Покупка без сети')
  await d.getByRole('button', { name: /^Добавить/ }).click()
  await page.waitForTimeout(900)
  const after = await page.locator('main').innerText()
  check('покупка добавляется без сети', after.includes('Покупка без сети'))
}

// Шрифты должны быть в офлайн-кэше
const fontsCached = await page.evaluate(async () => {
  const urls = [...(await caches.keys())]
  let found = 0
  for (const key of urls) {
    const cache = await caches.open(key)
    const keys = await cache.keys()
    if (keys.some((r) => r.url.includes('.woff2'))) found++
  }
  return found
})
check('шрифты лежат в офлайн-кэше', fontsCached >= 1, String(fontsCached))

await context.setOffline(false)
await browser.close()
check('нет ошибок на странице', errors.length === 0, errors.slice(0, 2).join(' | '))

console.log(`\n${failures === 0 ? 'Офлайн работает' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
