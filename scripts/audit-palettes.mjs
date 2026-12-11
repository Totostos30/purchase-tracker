/**
 * Контраст всех палитр: WCAG-пары для текста, кнопок и рамок.
 * Пять светлых и пять тёмных вариантов проверяются по tokens.css.
 *
 * node scripts/audit-palettes.mjs
 */
import fs from 'node:fs'

const css = fs.readFileSync('src/styles/tokens.css', 'utf8')
const blocks = [...css.matchAll(/\[data-palette='(\w+)'\]\[data-theme='(\w+)'\]\s*\{([\s\S]*?)\n\}/g)]

// «Бумага» — базовая тема без отдельного селектора, добавляем её в проверку
const root = css.match(/:root\s*\{([\s\S]*?)\n\}/)
const darkBase = css.match(/\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)
if (root) blocks.unshift(['', 'paper', 'light', root[1]])
if (darkBase) blocks.unshift(['', 'paper', 'dark', darkBase[1]])

function vars(body) {
  const out = {}
  for (const match of body.matchAll(/--c-([\w-]+):\s*([^;]+);/g)) out[match[1]] = match[2].trim()
  return out
}

function rgb(hex) {
  const value = hex.replace('#', '')
  return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
}

function luminance(hex) {
  return rgb(hex)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
}

function contrast(a, b) {
  if (!a?.startsWith('#') || !b?.startsWith('#') || a.length !== 7 || b.length !== 7) return null
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const PAIRS = [
  ['текст на фоне', 'ink', 'base', 4.5],
  ['текст на карточке', 'ink', 'surface', 4.5],
  ['вторичный текст', 'ink-muted', 'surface', 4.5],
  ['мелкий текст', 'ink-faint', 'surface', 4.5],
  ['кнопка', 'accent-ink', 'accent', 4.5],
  ['опасная кнопка', 'ink-inverse', 'danger', 4.5],
  ['доход', 'income', 'surface', 4.5],
  ['расход', 'expense', 'surface', 4.5],
  ['долг', 'debt', 'surface', 4.5],
  ['рамка поля', 'line-strong', 'base', 3],
]

let failed = 0
for (const [, palette, theme, body] of blocks) {
  const values = vars(body)
  const bad = []
  const summary = []
  for (const [label, foreground, background, minimum] of PAIRS) {
    const ratio = contrast(values[foreground], values[background])
    if (ratio === null) continue
    summary.push(`${label} ${ratio.toFixed(1)}`)
    if (ratio < minimum) bad.push(`${label}: ${ratio.toFixed(2)} < ${minimum}`)
  }
  const status = bad.length === 0 ? '✓' : '✗'
  console.log(`${status} ${palette}/${theme}: ${summary.join(' · ')}`)
  if (bad.length > 0) {
    failed += 1
    console.log(`  ${bad.join(', ')}`)
  }
}

if (blocks.length === 0) {
  console.error('Не нашёл палитры в tokens.css')
  process.exitCode = 1
} else if (failed > 0) {
  console.error(`\nПровалено палитр: ${failed}`)
  process.exitCode = 1
} else {
  console.log(`\nВсе палитры проходят WCAG AA: ${blocks.length}`)
}
