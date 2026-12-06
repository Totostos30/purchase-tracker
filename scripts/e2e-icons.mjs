/**
 * Проверка «старые эмодзи → иконки» на реальном приложении: кладём запись
 * со старым полем emoji прямо в базу и перезагружаем страницу.
 * Запуск: node scripts/e2e-icons.mjs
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

await page.goto(`${base}/?dev=1#/settings`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)

// Кладём «старую» запись категории и копилки
await page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('purchase-tracker')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  await new Promise((resolve) => {
    const tx = db.transaction(['categories', 'pots'], 'readwrite')
    tx.objectStore('categories').put({
      id: 'legacy-legacy',
      name: 'Старая',
      emoji: '🚌',
      color: '#3a6fa4',
      kind: 'expense',
      sort: 200,
      archived: 0,
    })
    tx.objectStore('pots').put({
      id: 'pot-legacy',
      title: 'Старая копилка',
      emoji: '✈️',
      color: '#2f7d5a',
      targetCents: 0,
      sort: 99,
      archived: 0,
      createdAt: 1,
      updatedAt: 1,
    })
    tx.oncomplete = () => resolve(null)
    tx.onerror = () => resolve(null)
  })
  db.close()
})

await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1000)

const rows = await page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('purchase-tracker')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const all = (table) =>
    new Promise((resolve) => {
      const r = db.transaction(table).objectStore(table).getAll()
      r.onsuccess = () => resolve(r.result)
    })
  const result = { categories: await all('categories'), pots: await all('pots') }
  db.close()
  return result
})

const legacy = rows.categories.find((c) => c.id === 'legacy-legacy')
check('старая категория получила иконку', legacy?.icon === 'bus', JSON.stringify(legacy?.icon))
check('эмодзи из категории удалён', legacy ? !('emoji' in legacy) : false)
const pot = rows.pots.find((p) => p.id === 'pot-legacy')
check('старая копилка получила иконку', pot?.icon === 'plane', JSON.stringify(pot?.icon))
check('эмодзи из копилки удалён', pot ? !('emoji' in pot) : false)

await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const svgCount = await page.locator('main svg').count()
check('в интерфейсе рисуются svg-иконки', svgCount > 0, `svg: ${svgCount}`)
const hasEmoji = await page.evaluate(() => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(document.body.innerText))
check('эмодзи в интерфейсе нет', !hasEmoji)

await browser.close()
console.log(`\n${failures === 0 ? 'Иконки работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
