import { chromium } from '@playwright/test'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
await page.goto('http://127.0.0.1:5179/?dev=1#/', { waitUntil: 'networkidle' })
await page.evaluate(async () => {
  await window.__clearAll?.()
  await window.__seedDemo?.()
})
await page.waitForTimeout(600)
await page.evaluate(() => window.scrollTo(0, 1200))
await page.waitForTimeout(400)
console.log('debug до:', await page.evaluate(() => window.__scrollDebug?.()))

const row = page.locator('button', { hasText: /−/ }).first()
await row.click()
await page.waitForTimeout(500)
console.log('во время:', await page.evaluate(() => ({ debug: window.__scrollDebug?.(), y: window.scrollY })))

await page.keyboard.press('Escape')
await page.waitForTimeout(700)
console.log('после:', await page.evaluate(() => ({ debug: window.__scrollDebug?.(), y: window.scrollY, restored: window.__restored })))
await browser.close()
