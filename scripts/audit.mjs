/**
 * Мобильный аудит интерфейса по реальному DOM: переполнение, тап-таргеты,
 * контраст текста, липкие заголовки. Запуск:
 *   node scripts/audit.mjs [--url http://127.0.0.1:5179] [--only history]
 * Результат: консоль + docs/audit/mobile-audit.json
 */
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { seedViaUi } from './lib/seed.mjs'

const args = process.argv.slice(2)
const argValue = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const base = argValue('--url', 'http://127.0.0.1:5179')
const only = argValue('--only', null)
const theme = argValue('--theme', 'light')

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

/* Всё, что считается внутри страницы (сериализуется Playwright) */
const auditFn = () => {
  const vw = window.innerWidth
  const round = (n) => Math.round(n * 10) / 10

  const parseColor = (value) => {
    const m = value.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    const [r, g, b] = parts
    return { r, g, b, a: parts.length > 3 ? parts[3] : 1 }
  }

  const lum = ({ r, g, b }) => {
    const f = (c) => {
      const s = c / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }

  const contrast = (fg, bg) => {
    const a = lum(fg)
    const b = lum(bg)
    const [hi, lo] = a > b ? [a, b] : [b, a]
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

  const inScrollX = (el) => {
    let n = el.parentElement
    while (n && n !== document.documentElement) {
      const s = getComputedStyle(n)
      if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 1) return true
      n = n.parentElement
    }
    return false
  }

  const shortPath = (el) => {
    const bits = []
    let node = el
    for (let i = 0; i < 3 && node && node !== document.body; i++) {
      const tag = node.tagName.toLowerCase()
      const cls = (node.className && typeof node.className === 'string' ? node.className : '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .join('.')
      bits.unshift(cls ? `${tag}.${cls}` : tag)
      node = node.parentElement
    }
    return bits.join('>')
  }

  const docOverflow =
    Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw

  const overflowing = []
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || inScrollX(el)) continue
    const r = el.getBoundingClientRect()
    if (r.right > vw + 1.5 || r.left < -1.5) {
      overflowing.push({ path: shortPath(el), left: round(r.left), right: round(r.right) })
    }
  }

  const smallTargets = []
  for (const el of document.querySelectorAll(
    'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab]',
  )) {
    if (!visible(el)) continue
    const r = el.getBoundingClientRect()
    if (r.height < 43.5 || r.width < 43.5) {
      smallTargets.push({
        path: shortPath(el),
        label: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 34),
        w: round(r.width),
        h: round(r.height),
      })
    }
  }

  const tinyText = []
  const lowContrast = []
  const seen = new Set()
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (!own) continue
    const s = getComputedStyle(el)
    const size = parseFloat(s.fontSize)
    const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 34)
    if (size < 13 && !el.closest('nav')) tinyText.push({ path: shortPath(el), size, text })

    const fg = parseColor(s.color)
    const bg = effectiveBg(el)
    if (!fg) continue
    const ratio = contrast(fg, bg)
    const weight = Number(s.fontWeight) || 400
    const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5
    if (ratio < need) {
      const key = `${shortPath(el)}|${Math.round(ratio * 10)}|${text}`
      if (seen.has(key)) continue
      seen.add(key)
      lowContrast.push({ path: shortPath(el), text, ratio: round(ratio), need })
    }
  }

  const nav = document.querySelector('nav[aria-label]')
  return {
    viewport: { vw, vh: window.innerHeight },
    docOverflow: round(docOverflow),
    scrollHeight: document.documentElement.scrollHeight,
    overflowing: overflowing.slice(0, 8),
    smallTargets: smallTargets.slice(0, 8),
    tinyText: tinyText.slice(0, 8),
    lowContrast: lowContrast.slice(0, 8),
    tabbarHeight: nav ? round(nav.getBoundingClientRect().height) : null,
  }
}

const stickyFn = () => {
  const month = document.querySelector('[data-month-bar]')
  const heads = [...document.querySelectorAll('[data-day-header]')]
  const top = (el) => (el ? Math.round(el.getBoundingClientRect().top) : null)
  return {
    scrollY: Math.round(window.scrollY),
    monthTop: top(month),
    dayTop: heads.map(top).find((t) => t !== null && Math.abs(t - 34) <= 3) ?? null,
  }
}

/**
 * Состояния, которые не видны на скриншоте: клавиатурный обход (Tab) и
 * нажатая плашка. Проверяем только настройки — там и новые экраны (валюта,
 * журнал ошибок), и уже существующие контролы.
 */
const readButtonState = (locator) =>
  locator.evaluate((el) => ({
    pressed: el.getAttribute('aria-pressed') === 'true',
    background: getComputedStyle(el).backgroundColor,
  }))

async function checkStates(page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo(0, 0)
  })

  const stops = []
  for (let index = 0; index < 18; index += 1) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body || !(el instanceof HTMLElement)) return null
      const style = getComputedStyle(el)
      return {
        label: (el.getAttribute('aria-label') || el.textContent || el.tagName)
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 32),
        tag: el.tagName.toLowerCase(),
        ring: parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== 'none',
      }
    })
    if (info) stops.push(info)
  }

  const usd = page.getByRole('button', { name: 'Доллар (USD)', exact: true })
  const rub = page.getByRole('button', { name: 'Рубль (RUB)', exact: true })
  let pressedWorks = false
  let pressedNote = 'кнопки валюты не найдены'

  if ((await usd.count()) > 0 && (await rub.count()) > 0) {
    await usd.click()
    await page.waitForTimeout(240)
    const active = await readButtonState(usd)
    const idle = await readButtonState(rub)
    pressedWorks = active.pressed && !idle.pressed && active.background !== idle.background
    pressedNote = `USD ${active.background} / RUB ${idle.background}`
    await rub.click()
    await page.waitForTimeout(160)
  }

  const withoutRing = stops.filter((stop) => !stop.ring)
  return {
    stops: stops.length,
    unique: new Set(stops.map((stop) => stop.label)).size,
    withoutRing: withoutRing.slice(0, 3).map((stop) => stop.label),
    reachesCurrency: stops.some((stop) => stop.label.includes('Доллар (USD)')),
    pressedWorks,
    pressedNote,
  }
}

await mkdir(path.resolve('docs/audit'), { recursive: true })
const browser = await chromium.launch()
const report = { generatedAt: new Date().toISOString(), base, results: [] }
let problems = 0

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
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await seedViaUi(page, base)

  for (const p of pages) {
    await page.goto(base + p.hash, { waitUntil: 'networkidle' })
    await page.waitForTimeout(900)
    const data = await page.evaluate(auditFn)

    let sticky = null
    if (p.name === 'history') {
      await page.evaluate(() => window.scrollTo(0, 900))
      await page.waitForTimeout(320)
      sticky = await page.evaluate(stickyFn)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(150)
    }

    // Состояния: клавиатура и нажатая плашка валюты
    const states = p.name === 'settings' ? await checkStates(page) : null

    const entry = { page: p.name, viewport: vp.tag, ...data, sticky, states, errors: [...errors] }
    report.results.push(entry)
    errors.length = 0

    const issues = []
    if (data.docOverflow > 1) issues.push(`переполнение ${data.docOverflow}px`)
    if (data.overflowing.length) issues.push(`вылезает ${data.overflowing.length}`)
    if (data.smallTargets.length) issues.push(`таргеты ${data.smallTargets.length}`)
    if (data.lowContrast.length) issues.push(`контраст ${data.lowContrast.length}`)
    if (data.tinyText.length) issues.push(`мелкий текст ${data.tinyText.length}`)
    if (sticky && (sticky.monthTop !== 0 || sticky.dayTop === null)) issues.push(`sticky ${JSON.stringify(sticky)}`)
    if (states) {
      if (states.stops < 8) issues.push(`клавиатура: ${states.stops} остановок`)
      if (states.withoutRing.length) issues.push(`фокус без кольца: ${states.withoutRing.join(', ')}`)
      if (!states.reachesCurrency) issues.push('Tab не доходит до валюты')
      if (!states.pressedWorks) issues.push('нажатая валюта не отличается')
    }
    if (entry.errors.length) issues.push(`ошибки JS ${entry.errors.length}`)
    if (issues.length) problems++

    console.log(`${p.name.padEnd(11)} ${vp.tag.padEnd(8)} ${theme.padEnd(5)} doc=${data.docOverflow}px  ${issues.length ? '⚠ ' + issues.join(', ') : '✓ чисто'}`)
    for (const t of data.smallTargets.slice(0, 3)) console.log(`   таргет ${t.w}x${t.h} «${t.label}» ${t.path}`)
    for (const c of data.lowContrast.slice(0, 3)) console.log(`   контраст ${c.ratio}/${c.need} «${c.text}» ${c.path}`)
    for (const o of data.overflowing.slice(0, 3)) console.log(`   вылезает: ${o.path} [${o.left}..${o.right}]`)
    for (const e of entry.errors.slice(0, 2)) console.log(`   ошибка: ${e.slice(0, 160)}`)
    if (states) {
      console.log(
        `   состояния: Tab=${states.stops} (уникальных ${states.unique}), без кольца ${states.withoutRing.length}, валюта нажата: ${states.pressedWorks ? 'да' : 'нет'}`,
      )
    }
  }

  await context.close()
}

await browser.close()
await writeFile(path.resolve('docs/audit/mobile-audit.json'), JSON.stringify(report, null, 2), 'utf8')
console.log(`\nпроблемных прогонов: ${problems}/${report.results.length}`)
process.exitCode = problems === 0 ? 0 : 1
