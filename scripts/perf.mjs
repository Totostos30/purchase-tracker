/**
 * Замеры производительности на собранной версии (preview).
 *
 *   npm run preview
 *   node scripts/perf.mjs
 *
 * Печатает размеры чанков, время загрузки, длинные задачи, FPS при переходах.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = process.env.URL ?? 'http://127.0.0.1:4173'

/* Размеры собранных чанков */
const dist = 'dist/assets'
const chunks = fs
  .readdirSync(dist)
  .filter((name) => name.endsWith('.js'))
  .map((name) => ({ name, kb: Math.round(fs.statSync(path.join(dist, name)).size / 1024) }))
  .sort((a, b) => b.kb - a.kb)

console.log('=== самые крупные чанки ===')
for (const chunk of chunks.slice(0, 8)) console.log(` ${String(chunk.kb).padStart(4)} КБ  ${chunk.name}`)
console.log(` всего JS: ${chunks.reduce((sum, chunk) => sum + chunk.kb, 0)} КБ в ${chunks.length} файлах`)

const cssFiles = fs.readdirSync(dist).filter((name) => name.endsWith('.css'))
console.log(` CSS: ${cssFiles.map((name) => Math.round(fs.statSync(path.join(dist, name)).size / 1024) + ' КБ').join(', ')}`)

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await context.newPage()

const client = await context.newCDPSession(page)
await client.send('Performance.enable')

/* Длинные задачи и FPS будем собирать из страницы */
await context.addInitScript(() => {
  window.__long = []
  window.__frames = []
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__long.push(Math.round(entry.duration))
    }).observe({ entryTypes: ['longtask'] })
  } catch {
    /* longtask не везде поддерживается */
  }
  const tick = (now) => {
    window.__frames.push(now)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})

const started = Date.now()
await page.goto(`${BASE}/?dev=1#/`, { waitUntil: 'networkidle' })
const loadMs = Date.now() - started
await page.waitForTimeout(600)

const metrics = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0]
  const paint = performance.getEntriesByType('paint')
  const fcp = paint.find((entry) => entry.name === 'first-contentful-paint')
  return {
    domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
    load: nav ? Math.round(nav.loadEventEnd) : null,
    fcp: fcp ? Math.round(fcp.startTime) : null,
    longTasks: window.__long ?? [],
    heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1024 / 1024) : null,
  }
})

/* FPS на переходах между экранами */
const measureFps = async (route, label) => {
  const before = await page.evaluate(() => ({
    frames: (window.__frames ?? []).length,
    long: (window.__long ?? []).length,
  }))

  await page.evaluate((target) => {
    window.location.hash = target
  }, route)
  await page.waitForTimeout(520)

  const longDuringTransition = await page.evaluate((count) => (window.__long ?? []).length - count, before.long)

  // Чистое состояние после перехода: 400 мс кадров
  await page.evaluate(() => {
    window.__frames = []
  })
  await page.waitForTimeout(400)

  const stats = await page.evaluate((name) => {
    const frames = window.__frames ?? []
    if (frames.length < 5) return { name, fps: 0, worst: 0, samples: frames.length }
    const deltas = frames.slice(1).map((value, index) => value - frames[index])
    const worst = Math.max(...deltas)
    const avg = deltas.reduce((sum, value) => sum + value, 0) / deltas.length
    return { name, fps: Math.round(1000 / avg), worst: Math.round(worst), samples: frames.length }
  }, label)

  return { ...stats, longDuringTransition }
}

const routes = [
  ['#/money', 'История → Деньги'],
  ['#/stats', 'Деньги → Статистика'],
  ['#/categories', 'Статистика → Категории'],
  ['#/', 'Категории → История'],
]
const fps = []
for (const [route, label] of routes) fps.push(await measureFps(route, label))

console.log('\n=== загрузка ===')
console.log(` навигация целиком: ${loadMs} мс`)
console.log(` DOMContentLoaded: ${metrics.domContentLoaded} мс · load: ${metrics.load} мс · первый контент: ${metrics.fcp} мс`)
console.log(` длинных задач: ${metrics.longTasks.length}${metrics.longTasks.length ? ' (' + metrics.longTasks.slice(0, 6).join(', ') + ' мс)' : ''}`)
console.log(` JS-куча: ${metrics.heapMb} МБ`)

console.log('\n=== анимации переходов ===')
for (const item of fps) console.log(` ${item.name}: ${item.fps} fps, худший кадр ${item.worst} мс, длинных задач в переходе ${item.longDuringTransition}`)

await browser.close()

const problems = []
const worstFrame = Math.max(...fps.map((item) => item.worst))
const worstFps = Math.min(...fps.map((item) => item.fps))
if (worstFps < 55) problems.push(`fps ниже 55: ${worstFps}`)
const slowTransitions = fps.filter((item) => item.longDuringTransition > 0)
if (slowTransitions.length) problems.push(`длинные задачи в переходах: ${slowTransitions.map((item) => item.name).join(', ')}`)
if (worstFrame > 20) problems.push(`худший кадр ${worstFrame} мс (порог 20)`)
if (metrics.longTasks.length > 3) problems.push(`длинных задач ${metrics.longTasks.length}, ожидали не больше 3`)

if (problems.length) {
  console.log('\nПРОБЛЕМЫ: ' + problems.join(' · '))
  process.exitCode = 1
} else {
  console.log('\nПроизводительность в норме: ≥ 55 fps, худший кадр < 20 мс')
}
