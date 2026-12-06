/**
 * Второй лист сравнения: интерфейсные иконки (кнопки, навигация, действия).
 * Запуск: node scripts/icons-compare-ui.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const PACKS = [
  { prefix: 'lucide', title: 'Lucide' },
  { prefix: 'tabler', title: 'Tabler' },
  { prefix: 'ph', title: 'Phosphor' },
  { prefix: 'iconoir', title: 'Iconoir' },
  { prefix: 'solar', title: 'Solar' },
  { prefix: 'hugeicons', title: 'Hugeicons' },
]

const CONCEPTS = [
  { label: 'Плюс', names: ['plus', 'add', 'plus-01', 'add-bold'] },
  { label: 'Камера', names: ['camera', 'camera-01', 'camera-bold'] },
  { label: 'Правка', names: ['pencil', 'edit', 'pencil-01', 'edit-bold'] },
  { label: 'Удалить', names: ['trash', 'trash-2', 'bin', 'delete', 'trash-01', 'trash-bin'] },
  { label: 'Галочка', names: ['check', 'check-circle', 'check-01', 'tick'] },
  { label: 'Крестик', names: ['x', 'close', 'xmark', 'close-bold'] },
  { label: 'Стрелка', names: ['chevron-right', 'arrow-right', 'arrow-right-01', 'alt-arrow-right'] },
  { label: 'Назад', names: ['arrow-left', 'chevron-left', 'arrow-left-01'] },
  { label: 'График', names: ['chart-bar', 'chart-no-axes-column', 'bar-chart', 'chart-01', 'chart'] },
  { label: 'Настройки', names: ['settings', 'settings-2', 'gear', 'cog', 'settings-01'] },
  { label: 'Деньги', names: ['banknote', 'money', 'wallet', 'cash', 'money-01'] },
  { label: 'Календарь', names: ['calendar', 'calendar-days', 'calendar-01'] },
  { label: 'Поиск', names: ['search', 'magnifying-glass', 'search-01'] },
  { label: 'Фильтр', names: ['filter', 'funnel', 'filter-01'] },
]

const CACHE = 'docs/icons/cache'
fs.mkdirSync(CACHE, { recursive: true })

async function getJson(url) {
  const file = path.join(CACHE, url.replace(/[^a-z0-9]+/gi, '_').slice(0, 180) + '.json')
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  const json = await res.json()
  fs.writeFileSync(file, JSON.stringify(json), 'utf8')
  return json
}

async function iconExists(prefix, name) {
  const file = path.join(CACHE, `exists_${prefix}_${name}.json`)
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const res = await fetch(`https://api.iconify.design/${prefix}/${encodeURIComponent(name)}.svg`)
  fs.writeFileSync(file, JSON.stringify(res.ok), 'utf8')
  return res.ok
}

async function iconNames(prefix) {
  const collection = await getJson(`https://api.iconify.design/collection?prefix=${prefix}`)
  const names = new Set()
  const add = (list) => {
    for (const item of list ?? []) if (typeof item === 'string') names.add(item)
  }
  add(collection.uncategorized)
  for (const items of Object.values(collection.categories ?? {})) add(items)
  return names
}

async function pickIcon(prefix, concept, available) {
  for (const candidate of concept.names) {
    const variants =
      prefix === 'solar' ? [`${candidate}-bold`, `${candidate}-linear`, candidate] : [candidate]
    for (const name of variants) {
      if (available.has(name)) return name
      if (await iconExists(prefix, name)) return name
    }
  }
  return null
}

const rows = []
for (const pack of PACKS) {
  const available = await iconNames(pack.prefix)
  const cells = []
  for (const concept of CONCEPTS) {
    const name = await pickIcon(pack.prefix, concept, available)
    if (!name) {
      cells.push({ svg: null })
      continue
    }
    const data = await getJson(
      `https://api.iconify.design/${pack.prefix}.json?icons=${encodeURIComponent(name)}`,
    )
    const body = data.icons?.[name]?.body ?? null
    const width = data.width ?? 24
    const height = data.height ?? 24
    cells.push({
      concept: concept.label,
      name,
      svg: body
        ? `<svg viewBox="0 0 ${width} ${height}" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
        : null,
    })
  }
  rows.push({ pack, cells })
  console.log(`${pack.title}: ${cells.filter((c) => c.svg).length}/${CONCEPTS.length}`)
}

const head = CONCEPTS.map((c) => `<th>${c.label}</th>`).join('')
const body = rows
  .map(
    (row) => `<tr>
      <th class="pack"><b>${row.pack.title}</b></th>
      ${row.cells.map((cell) => `<td title="${cell.name ?? ''}">${cell.svg ?? '<span class="none">—</span>'}</td>`).join('')}
    </tr>`,
  )
  .join('')

const html = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 28px 32px; background: #eff1e8; color: #1b1f1c;
         font: 14px/1.35 "Segoe UI", system-ui, sans-serif; }
  h1 { margin: 0 0 6px; font-size: 20px; font-weight: 650 }
  p.sub { margin: 0 0 20px; color: #5b625c; font-size: 13px }
  table { border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 16px; overflow: hidden }
  th, td { padding: 10px 12px; text-align: center; border-bottom: 1px solid #e3e6dc }
  thead th { font-size: 12px; font-weight: 600; color: #5b625c }
  tbody tr:last-child th, tbody tr:last-child td { border-bottom: 0 }
  th.pack { text-align: left; min-width: 150px; font-size: 14.5px; font-weight: 650 }
  td svg { display: block; margin: 0 auto }
  .none { color: #b9beb6 }
  tr:nth-child(even) td { background: #fafbf7 }
</style>
<h1>Интерфейсные иконки в тех же наборах</h1>
<p class="sub">Размер 28 px, обводка 1.7 px.</p>
<table>
  <thead><tr><th class="pack">Набор</th>${head}</tr></thead>
  <tbody>${body}</tbody>
</table>`

fs.writeFileSync('docs/icons/compare-ui.html', html, 'utf8')

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1100, height: 400 }, deviceScaleFactor: 2 })
await page.setContent(html, { waitUntil: 'networkidle' })
await page.screenshot({ path: 'docs/icons/compare-ui.png', fullPage: true })
await browser.close()

console.log('готово: docs/icons/compare-ui.png')
