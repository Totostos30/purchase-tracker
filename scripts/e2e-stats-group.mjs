/**
 * Статистика: раскрытие группы по датам и снятие выделения по клику мимо.
 *
 * node scripts/e2e-stats-group.mjs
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
})
await page.waitForTimeout(400)

/* Группа из двух покупок в разные дни + одна обычная (иначе «мало данных») */
await page.evaluate(async () => {
  const open = () =>
    new Promise((resolve) => {
      const request = indexedDB.open('purchase-tracker')
      request.onsuccess = () => resolve(request.result)
    })

  const db = await open()
  const today = new Date().toISOString().slice(0, 10)
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
  const now = Date.now()

  await new Promise((resolve) => {
    const tx = db.transaction(['entries', 'groups'], 'readwrite')
    tx.objectStore('groups').put({
      id: 'g-test',
      title: 'Готовка еды',
      icon: 'cooking-pot',
      color: '#3f7d58',
      createdAt: now,
      updatedAt: now,
    })
    tx.objectStore('entries').put({
      id: 'e-g1',
      kind: 'expense',
      amountCents: 40000,
      date: today,
      createdAt: now,
      updatedAt: now,
      groupId: 'g-test',
      title: 'Пятёрочка',
      source: 'manual',
    })
    tx.objectStore('entries').put({
      id: 'e-g2',
      kind: 'expense',
      amountCents: 20000,
      date: yesterday,
      createdAt: now + 1,
      updatedAt: now + 1,
      groupId: 'g-test',
      title: 'Магнит',
      source: 'manual',
    })
    tx.objectStore('entries').put({
      id: 'e-plain',
      kind: 'expense',
      amountCents: 15000,
      date: yesterday,
      createdAt: now + 2,
      updatedAt: now + 2,
      title: 'Кофе',
      source: 'manual',
    })
    tx.objectStore('entries').put({
      id: 'e-plain-2',
      kind: 'expense',
      amountCents: 10000,
      date: today,
      createdAt: now + 3,
      updatedAt: now + 3,
      title: 'Обед',
      source: 'manual',
    })
    tx.oncomplete = () => resolve(null)
    tx.onerror = () => resolve(null)
  })
  db.close()
})

await page.goto(`${BASE}/?dev=1#/stats`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)

const legendGroup = page.locator('section[aria-labelledby="stats-donut"] li button', { hasText: 'Готовка' }).first()
check('группа есть в легенде кольца', (await legendGroup.count()) > 0)

await legendGroup.click()
await page.waitForTimeout(400)

const expanded = await page.evaluate(() => {
  const list = document.querySelector('section[aria-labelledby="stats-donut"] ul[id]')
  if (!list) return null
  return [...list.querySelectorAll('li')].map((item) => item.textContent?.replace(/\s+/g, ' ').trim() ?? '')
})

check('группа раскрывается по покупкам', Boolean(expanded && expanded.length >= 2), JSON.stringify(expanded))
check(
  'видны разные покупки с суммами',
  Boolean(expanded?.some((row) => row.includes('Пятёрочка')) && expanded?.some((row) => row.includes('Магнит'))),
  JSON.stringify(expanded),
)

const dates = (expanded ?? []).map((row) => row.match(/\d{1,2}\s+\S+/)?.[0] ?? row)
check('в раскрытии разные даты', new Set(dates).size >= 2, JSON.stringify(dates))

/* Центр кольца: выбранный блок вместо «Всего» */
const centerText = () =>
  page.evaluate(() => {
    const ring = document.querySelector('section[aria-labelledby="stats-donut"] .aspect-square')
    return (ring?.textContent ?? '').replace(/\s+/g, ' ').trim()
  })

const centerSelected = await centerText()
check(
  'центр показывает название блока',
  centerSelected.includes('Готовка еды'),
  centerSelected,
)
check('в центре есть сумма блока', /600/.test(centerSelected), centerSelected)
check('в центре есть процент', /\d+\s?%/.test(centerSelected), centerSelected)
check('«Всего» скрыто при выбранном блоке', !centerSelected.includes('Всего'), centerSelected)

/* Тап по центру возвращает общую сумму */
await page
  .locator('section[aria-labelledby="stats-donut"] button[aria-label*="Показать"]')
  .first()
  .click()
await page.waitForTimeout(400)
const centerReset = await centerText()
check('тап по центру возвращает «Всего»', centerReset.includes('Всего'), centerReset)
check('название блока из центра ушло', !centerReset.includes('Готовка еды'), centerReset)

/* Клик мимо снимает выделение */
await legendGroup.click()
await page.waitForTimeout(400)
const reopened = await page.evaluate(() =>
  document.querySelector('section[aria-labelledby="stats-donut"] ul[id]'),
)
check('повторный тап по блоку снова выбирает его', reopened !== null)
await page.locator('h2', { hasText: 'Куда уходят деньги' }).click()
await page.waitForTimeout(400)
const afterOutside = await page.evaluate(() =>
  document.querySelector('section[aria-labelledby="stats-donut"] ul[id]'),
)
check('клик мимо снимает выделение', afterOutside === null)

/* «Бегунок» периода не перелетает между «Деньгами» и «Статистикой» */
await page.goto(`${BASE}/#/money`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Год', exact: true }).click()
await page.waitForTimeout(600)
await page.evaluate(() => {
  const samples = []
  window.__periodSamples = samples
  const start = performance.now()
  const grab = () => {
    const tablist = document.querySelector('div[aria-label="Период статистики"]')
    if (tablist) {
      const runner = [...tablist.querySelectorAll('span')].find(
        (el) => el.className.includes('absolute') && el.className.includes('inset-0'),
      )
      const active = tablist.querySelector('button[aria-selected="true"]')
      const r = runner?.getBoundingClientRect()
      const a = active?.getBoundingClientRect()
      if (r && a) samples.push(Math.round(Math.abs(r.x - a.x) + Math.abs(r.y - a.y)))
    }
    if (performance.now() - start < 900) requestAnimationFrame(grab)
  }
  requestAnimationFrame(grab)
})
await page.getByRole('button', { name: 'Статистика' }).click()
await page.waitForTimeout(1100)
const periodJump = await page.evaluate(
  () => (window.__periodSamples ?? []).filter((distance) => distance > 1).length,
)
check('бегунок периода не перелетает между экранами', periodJump === 0, `кадров с расхождением: ${periodJump}`)

/* Свой диапазон: календарь четвёртым элементом бара периода */
await page.goto(`${BASE}/?dev=1#/stats`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const customButton = page.getByRole('button', { name: 'Свой диапазон' })
check('календарь есть в баре периода', (await customButton.count()) === 1)
await customButton.click()
await page.waitForTimeout(500)

const rangeDialog = page.getByRole('dialog')
check('шит своего диапазона открылся', /Свой диапазон/.test(await rangeDialog.innerText()))
const dateInputs = rangeDialog.locator('input[type=date]')
check('в шите две даты', (await dateInputs.count()) === 2)

await dateInputs.nth(0).fill('2026-12-10')
await dateInputs.nth(1).fill('2026-12-01')
await page.waitForTimeout(300)
check(
  'неверный диапазон не применяется',
  await rangeDialog.getByRole('button', { name: 'Показать за период' }).isDisabled(),
)

await dateInputs.nth(0).fill('2026-12-08')
await dateInputs.nth(1).fill('2026-12-10')
await rangeDialog.getByRole('button', { name: 'Показать за период' }).click()
await page.waitForTimeout(1100)

const rangeText = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
check('статистика показывает выбранный диапазон', /8–10 декабря 2026/.test(rangeText), rangeText.slice(0, 90))
check('календарь отмечен активным', (await customButton.getAttribute('aria-pressed')) === 'true')

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Статистика групп в порядке' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
