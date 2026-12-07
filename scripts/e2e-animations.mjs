/**
 * Проверка анимаций переходов: View Transition запускается, длится недолго,
 * а при reduced-motion не запускается вовсе.
 *
 * node scripts/e2e-animations.mjs
 */
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:5179'
let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const browser = await chromium.launch()

/* ── 1. Обычный режим: переход есть ─────────────────────────────────── */
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await context.newPage()
page.on('pageerror', (error) => check('нет ошибок в консоли', false, String(error)))

await page.goto(`${BASE}/?dev=1#/`, { waitUntil: 'networkidle' })
await page.evaluate(() => {
  window.__vt = { started: 0, finished: 0, duration: 0 }
  const original = document.startViewTransition?.bind(document)
  if (!original) return
  document.startViewTransition = (callback) => {
    const startedAt = performance.now()
    const handle = original(callback)
    window.__vt.started += 1
    handle.finished
      .then(() => {
        window.__vt.finished += 1
        window.__vt.duration = Math.round(performance.now() - startedAt)
      })
      .catch(() => {})
    return handle
  }
})

const supported = await page.evaluate(() => typeof document.startViewTransition === 'function')
check('браузер поддерживает View Transitions', supported)

if (supported) {
  await page.getByRole('button', { name: /Деньги/ }).click()
  await page.waitForTimeout(700)

  const stats = await page.evaluate(() => window.__vt)
  check('переход запущен', stats.started >= 1, `запусков ${stats.started}`)
  check('переход завершился', stats.finished >= 1, `завершено ${stats.finished}`)
  check('длительность в разумных пределах', stats.duration > 60 && stats.duration < 600, `${stats.duration} мс`)

  const url = await page.evaluate(() => window.location.hash)
  check('роут действительно сменился', url === '#/money', url)
}

/* ── 2. Reduced motion: переход не нужен ────────────────────────────── */
const reduced = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
})
const reducedPage = await reduced.newPage()
await reducedPage.goto(`${BASE}/?dev=1#/`, { waitUntil: 'networkidle' })
await reducedPage.evaluate(() => {
  window.__vt = { started: 0 }
  const original = document.startViewTransition?.bind(document)
  if (!original) return
  document.startViewTransition = (callback) => {
    window.__vt.started += 1
    return original(callback)
  }
})
await reducedPage.getByRole('button', { name: /Деньги/ }).click()
await reducedPage.waitForTimeout(500)
const reducedStats = await reducedPage.evaluate(() => window.__vt ?? { started: 0 })
const reducedHash = await reducedPage.evaluate(() => window.location.hash)
check('при reduced-motion переход не запускается', reducedStats.started === 0, `запусков ${reducedStats.started}`)
check('при reduced-motion роут всё равно меняется', reducedHash === '#/money', reducedHash)

await browser.close()
console.log(`\n${failures === 0 ? 'Анимации переходов работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
