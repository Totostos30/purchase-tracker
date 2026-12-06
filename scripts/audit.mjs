/**
 * Мобильный аудит интерфейса без «на глазок»: измеряет реальный DOM.
 * Проверяет: горизонтальное переполнение, тап-таргеты, контраст текста,
 * перекрытие контента фиксированными панелями, слишком мелкий текст.
 *
 * Запуск: node scripts/audit.mjs [--url http://127.0.0.1:5179] [--only history]
 * Результат: консоль + docs/audit/mobile-audit.json
 */
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const argValue = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const base = argValue('--url', 'http://127.0.0.1:5179')
const only = argValue('--only', null)

const VIEWPORTS = [
  { width: 390, height: 844, tag: '390x844' },
  { width: 360, height: 640, tag: '360x640' },
  { width: 412, height: 915, tag: '412x915' },
]

const PAGES = [
  { name: 'history', hash: '/#/' },
  { name: 'categories', hash: '/#/categories' },
  { name: 'money', hash: '/#/money' },
  { name: 'stats', hash: '/#/stats' },
  { name: 'settings', hash: '/#/settings' },
]

const pages = only ? PAGES.filter((p) => p.name === only) : PAGES

const auditFn = () => {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const round = (n) => Math.round(n * 10) / 10

  const parseColor = (value) => {
    const m = value.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    const [r, g, b] = parts
    const a = parts.length > 3 ? parts[3] : 1
    return { r, g, b, a }
  }

  const lum = ({ r, g, b }) => {
    const f = (c) => {
      const s = c / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }

  const contrast = (fg, bg) => {
    const L1 = lum(fg)
    const L2 = lum(bg)
    const [hi, lo] = L1 > L2 ? [L1, L2] : [L2, L1]
    return (hi + 0.05) / (lo + 0.05)
  }

  const effectiveBg = (el) => {
    let node = el
    while (node && node !== document.documentElement) {
      const c = parseColor(getComputedStyle(node).backgroundColor)
      if (c && c.a > 0.85) return c
      node = node.parentElement
    }
    return parseColor(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 }
  }

  const visible = (el) => {
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }

  const path = (el) => {
    const bits = []
    let node = el
    for (let i = 0; i < 4 && node && node !== document.body; i++) {
      const tag = node.tagName.toLowerCase()
      const cls = (node.className && typeof node.className === 'string' ? node.className : '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 3)
        .join('.')
      bits.unshift(cls ? `${tag}.${cls}` : tag)
      node = node.parentElement
    }
    return bits.join(' > ')
  }

  // 1. Горизонтальное переполнение документа
  const docOverflow = Math.max(
    document.documentElement.scrollWidth,
    document.body.scrollWidth,
  ) - vw

  // 2. Элементы, вылезающие за вьюпорт по горизонтали
  const overflowing = []
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue
    const r = el.getBoundingClientRect()
    if (r.right > vw + 1.5 || r.left < -1.5) {
      overflowing.push({
        path: path(el),
        left: round(r.left),
        right: round(r.right),
        width: round(r.width),
      })
    }
  }

  // 3. Тап-таргеты меньше 44px (по короткой стороне) — только интерактивные
  const smallTargets = []
  const interactive = document.querySelectorAll(
    'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [tabindex]:not([tabindex="-1"])',
  )
  for (const el of interactive) {
    if (!visible(el)) continue
    const r = el.getBoundingClientRect()
    const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 42)
    if (r.height < 43.5 || r.width < 43.5) {
      smallTargets.push({ path: path(el), label, w: round(r.width), h: round(r.height) })
    }
  }

  // 4. Мелкий текст (< 11px)
  const tinyText = []
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue
    const hasOwnText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (!hasOwnText) continue
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (size < 11) tinyText.push({ path: path(el), size, text: (el.textContent || '').trim().slice(0, 40) })
  }

  // 5. Контраст текста
  const lowContrast = []
  const seen = new Set()
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue
    const hasOwnText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (!hasOwnText) continue
    const s = getComputedStyle(el)
    const fg = parseColor(s.color)
    if (!fg) continue
    const bg = effectiveBg(el)
    const ratio = contrast(fg, bg)
    const size = parseFloat(s.fontSize)
    const weight = Number(s.fontWeight) || 400
    const large = size >= 24 || (size >= 18.66 && weight >= 700)
    const need = large ? 3 : 4.5
    if (ratio < need) {
      const key = `${path(el)}|${Math.round(ratio * 10)}`
      if (seen.has(key)) continue
      seen.add(key)
      lowContrast.push({
        path: path(el),
        text: (el.textContent || '').trim().slice(0, 40),
        size,
        ratio: round(ratio),
        need,
      })
    }
  }

  // 6. Перекрытие фиксированных панелей контентом
  const fixedBars = [...document.querySelectorAll('body *')]
    .filter((el) => {
      if (!visible(el)) return false
      const pos = getComputedStyle(el).position
      return pos === 'fixed' || pos === 'sticky'
    })
    .map((el) => {
      const r = el.getBoundingClientRect()
      return { path: path(el), top: round(r.top), bottom: round(r.bottom), height: round(r.height) }
    })

  const main = document.querySelector('main')
  const mainRect = main ? main.getBoundingClientRect() : null
  const mainPadBottom = main ? parseFloat(getComputedStyle(main).paddingBottom) : 0

  // 7. Общая геометрия
  return {
    viewport: { vw, vh },
    docOverflow: round(docOverflow),
    scrollHeight: document.documentElement.scrollHeight,
    overflowing: overflowing.slice(0, 12),
    smallTargets: smallTargets.slice(0, 14),
    tinyText: tinyText.slice(0, 10),
    lowContrast: lowContrast.slice(0, 10),
    fixedBars,
    mainPadBottom: round(mainPadBottom),
    mainRect: mainRect ? { top: round(mainRect.top), height: round(mainRect.height) } : null,
    tabbarHeight: (() => {
      const nav = document.querySelector('nav[aria-label="Основная навигация"]')
      return nav ? round(nav.getBoundingClientRect().height) : null
    })(),
  }
}

await mkdir(path.resolve('docs/audit'), { recursive: true })
const browser = await chromium.launch()
const report = { generatedAt: new Date().toISOString(), base, results: [] }

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('pageerror', (e) => consoleErrors.push(String(e.message)))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })

  for (const p of pages) {
    await page.goto(base + p.hash, { waitUntil: 'networkidle' })
    await page.waitForTimeout(450)
    const data = await page.evaluate(auditFn)
    const entry = { page: p.name, viewport: vp.tag, ...data, consoleErrors: [...consoleErrors] }
    report.results.push(entry)
    consoleErrors.length = 0

    const issues = []
    if (data.docOverflow > 1) issues.push(`переполнение ${data.docOverflow}px`)
    if (data.overflowing.length) issues.push(`вылезает ${data.overflowing.length} эл.`)
    if (data.smallTargets.length) issues.push(`мелких таргетов ${data.smallTargets.length}`)
    if (data.lowContrast.length) issues.push(`низкий контраст ${data.lowContrast.length}`)
    if (data.tinyText.length) issues.push(`мелкий текст ${data.tinyText.length}`)

    console.log(
      `${p.name.padEnd(11)} ${vp.tag.padEnd(8)} doc=${data.docOverflow}px  ` +
        (issues.length ? `⚠ ${issues.join(', ')}` : '✓ чисто'),
    )
    if (data.smallTargets.length) {
      for (const t of data.smallTargets.slice(0, 5)) {
        console.log(`   таргет ${t.w}x${t.h} «${t.label}» ${t.path}`)
      }
    }
    if (data.lowContrast.length) {
      for (const c of data.lowContrast.slice(0, 4)) {
        console.log(`   контраст ${c.ratio} (нужно ${c.need}) «${c.text}» ${c.path}`)
      }
    }
    if (data.overflowing.length) {
      for (const o of data.overflowing.slice(0, 4)) {
        console.log(`   вылезает: ${o.path} left=${o.left} right=${o.right}`)
      }
    }
  }

  await context.close()
}

await browser.close()
await writeFile(path.resolve('docs/audit/mobile-audit.json'), JSON.stringify(report, null, 2), 'utf8')
console.log('\nreport: docs/audit/mobile-audit.json')
