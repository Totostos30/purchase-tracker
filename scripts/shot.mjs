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

  for (const p of pages) {
    await page.goto(base + p.hash, { waitUntil: 'networkidle' })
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

  await context.close()
}

await browser.close()
