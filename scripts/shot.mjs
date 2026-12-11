/**
 * Снимает экраны приложения в мобильных разрешениях для визуальной проверки.
 * Запуск: node scripts/shot.mjs [--url http://127.0.0.1:5173] [--only history]
 * Результат: docs/screens/<name>-<width>.png
 */
import { chromium } from '@playwright/test'
import { seedViaUi } from './lib/seed.mjs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const argValue = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const base = argValue('--url', 'http://127.0.0.1:5179')
const only = argValue('--only', null)
const outDir = path.resolve('docs/screens')

const VIEWPORTS = [
  { width: 390, height: 844, dpr: 3, tag: '390' },
  { width: 360, height: 640, dpr: 3, tag: '360' },
]

const PAGES = [
  { name: 'history', hash: '/#/' },
  { name: 'categories', hash: '/#/categories' },
  { name: 'money', hash: '/#/money' },
  { name: 'stats', hash: '/#/stats' },
  { name: 'settings', hash: '/#/settings' },
]

const pages = only ? PAGES.filter((p) => p.name === only) : PAGES

/** Четыре кадра README — светлая «Бумага», четыре — тёмный «Песок» */
function themeFor(name) {
  return ['history', 'entry-sheet', 'receipt-review', 'money'].includes(name)
    ? { theme: 'light', palette: 'paper' }
    : { theme: 'dark', palette: 'sand' }
}

async function applyTheme(page, theme, palette) {
  await page.evaluate(
    ({ nextTheme, nextPalette }) => {
      localStorage.setItem('pt.theme', nextTheme)
      localStorage.setItem('pt.palette', nextPalette)
      document.documentElement.dataset.theme = nextTheme
      document.documentElement.dataset.palette = nextPalette
    },
    { nextTheme: theme, nextPalette: palette },
  )
}

await mkdir(outDir, { recursive: true })
const browser = await chromium.launch()

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  })
  const page = await context.newPage()
  await seedViaUi(page, base)
  await page.waitForTimeout(500)

  // Семья для сценариев: форма покупки, чек и шит «Семья»
  await page.evaluate(async () => {
    await window.__addFamilyMember?.('Аня')
    await window.__addFamilyMember?.('Петя')
  })
  await page.waitForTimeout(400)

  for (const p of pages) {
    const sceneTheme = themeFor(p.name)
    await applyTheme(page, sceneTheme.theme, sceneTheme.palette)
    await page.goto(base + p.hash, { waitUntil: 'networkidle' })
    if (p.name === 'settings') await page.reload({ waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    const file = path.join(outDir, `${p.name}-${vp.tag}.png`)
    await page.screenshot({ path: file })
    console.log(`saved ${file}`)

    // Отдельный кадр для каждого состояния интерфейса, где оно есть
    if (p.name === 'categories') {
      await page.getByRole('button', { name: 'Добавить' }).first().click()
      await page.waitForTimeout(450)
      const sheet = path.join(outDir, `categories-sheet-${vp.tag}.png`)
      await page.screenshot({ path: sheet })
      console.log(`saved ${sheet}`)
    }
  }

  // Новая покупка с семейным делением (светлая «Бумага»)
  await applyTheme(page, 'light', 'paper')
  await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Добавить покупку' }).click()
  await page.waitForTimeout(500)
  const entry = page.getByRole('dialog')
  await entry.getByLabel('Сумма покупки').fill('900')
  await entry.getByPlaceholder('Молоко, обед, метро…').fill('Обед на неделю')
  await entry.getByRole('button', { name: 'Аня', exact: true }).click()
  await entry.getByRole('button', { name: 'Петя', exact: true }).click()
  await page.waitForTimeout(350)
  const entryFile = path.join(outDir, `entry-sheet-${vp.tag}.png`)
  await page.screenshot({ path: entryFile })
  console.log(`saved ${entryFile}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  // Долги из демо-данных (тёмный «Песок»)
  await applyTheme(page, 'dark', 'sand')
  await page.goto(`${base}/#/money`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.getByRole('tab', { name: 'Долги' }).click()
  await page.waitForTimeout(600)
  const debtsFile = path.join(outDir, `debts-${vp.tag}.png`)
  await page.screenshot({ path: debtsFile })
  console.log(`saved ${debtsFile}`)

  // Семья в настройках (тёмный «Песок»)
  await page.goto(`${base}/#/settings`, { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^Семья/ }).click()
  await page.waitForTimeout(600)
  const familyFile = path.join(outDir, `family-sheet-${vp.tag}.png`)
  await page.screenshot({ path: familyFile })
  console.log(`saved ${familyFile}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  // Проверка чека: доля на конкретной позиции (светлая «Бумага»)
  await applyTheme(page, 'light', 'paper')
  await page.goto(`${base}/?dev=1#/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.evaluate(async () => {
    await window.__seedReceiptDraft?.()
  })
  await page.waitForTimeout(700)
  const review = page.getByRole('dialog', { name: 'Проверьте чек' })
  await review.getByRole('button', { name: 'Аня', exact: true }).first().click()
  await page.waitForTimeout(350)
  const receiptFile = path.join(outDir, `receipt-review-${vp.tag}.png`)
  await page.screenshot({ path: receiptFile })
  console.log(`saved ${receiptFile}`)

  await context.close()
}

await browser.close()
