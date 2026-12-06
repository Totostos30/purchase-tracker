/**
 * Собирает примеры иконок из наборов через Iconify API (по списку имён, без поиска)
 * и делает сравнительную картинку: строки — наборы, столбцы — понятия приложения.
 *
 * Запуск: node scripts/icons-compare.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const PACKS = [
  { prefix: 'lucide', title: 'Lucide', license: 'ISC', note: 'тонкие линии 1.5 px, 1 600 иконок' },
  { prefix: 'tabler', title: 'Tabler', license: 'MIT', note: '2 px, 5 900 иконок — самое полное' },
  { prefix: 'ph', title: 'Phosphor', license: 'MIT', note: '6 начертаний, 9 000 иконок' },
  { prefix: 'iconoir', title: 'Iconoir', license: 'MIT', note: 'скруглённые, 1 600 иконок' },
  { prefix: 'solar', title: 'Solar linear', license: 'CC BY 4.0', note: '7 400 иконок, 4 стиля' },
  { prefix: 'hugeicons', title: 'Hugeicons', license: 'MIT', note: 'современные, 4 000 иконок' },
]

/** Понятия приложения: подпись и возможные имена в наборах (по приоритету) */
const CONCEPTS = [
  { label: 'Продукты', names: ['shopping-cart', 'shopping-bag', 'cart-large', 'shopping-cart-01', 'shopping-basket'] },
  { label: 'Кафе', names: ['coffee', 'coffee-01', 'coffee-cup', 'coffee-cup-01', 'cup', 'cup-soda'] },
  { label: 'Транспорт', names: ['bus', 'bus-front', 'bus-01', 'bus-simple'] },
  { label: 'Жильё', names: ['house', 'home', 'home-2', 'house-01', 'home-01', 'home-smile'] },
  { label: 'Здоровье', names: ['heart-pulse', 'heart-pulse-bold', 'heartbeat', 'heart-rate', 'heart', 'health', 'health-shield', 'medical'] },
  { label: 'Учёба', names: ['book-open', 'book', 'books', 'book-01', 'graduation-cap'] },
  { label: 'Одежда', names: ['shirt', 't-shirt', 'tshirt', 'shirt-01'] },
  { label: 'Связь', names: ['smartphone', 'phone', 'device-mobile', 'mobile', 'smartphone-device'] },
  { label: 'Подарки', names: ['gift', 'gift-01', 'present'] },
  { label: 'Прочее', names: ['sparkles', 'sparkle', 'star-four', 'magic-wand', 'sparkles-01'] },
  { label: 'Доход', names: ['wallet', 'wallet-money', 'wallet-01', 'banknote'] },
  { label: 'Камера', names: ['camera', 'camera-plus', 'camera-01'] },
  { label: 'Плюс', names: ['plus', 'add', 'plus-01', 'add-01'] },
  { label: 'Правка', names: ['pencil', 'edit', 'pen', 'edit-pencil', 'pencil-01'] },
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

/** Все имена набора (плоский список) */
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


/** Быстрая проверка: отдаёт ли Iconify такую иконку */
async function iconExists(prefix, name) {
  const file = path.join(CACHE, `exists_${prefix}_${name}.json`)
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const res = await fetch(`https://api.iconify.design/${prefix}/${encodeURIComponent(name)}.svg`, {
    method: 'GET',
  })
  const ok = res.ok
  fs.writeFileSync(file, JSON.stringify(ok), 'utf8')
  return ok
}

/** Ищет имя: сначала в списке набора, потом прямым запросом (для стилей Solar) */
async function pickIcon(prefix, concept, available) {
  for (const candidate of concept.names) {
    const variants = prefix === 'solar' ? [`${candidate}-bold`, candidate] : [candidate]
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
  const collectionInfo = await getJson(`https://api.iconify.design/collection?prefix=${pack.prefix}`)
  console.log(`${pack.title}: всего иконок ${collectionInfo.total ?? available.size}`)
  const cells = []
  for (const concept of CONCEPTS) {
    const name = await pickIcon(pack.prefix, concept, available)
    if (!name) {
      cells.push({ concept: concept.label, svg: null })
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
        ? `<svg viewBox="0 0 ${width} ${height}" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
        : null,
    })
  }
  rows.push({ pack, cells })
  console.log(`${pack.title}: ${cells.filter((c) => c.svg).length}/${CONCEPTS.length}`)
  console.log('   ' + cells.map((c) => c.name ?? '—').join(', '))
}

const head = CONCEPTS.map((c) => `<th>${c.label}</th>`).join('')
const tableBody = rows
  .map(
    (row) => `<tr>
      <th class="pack"><b>${row.pack.title}</b><span>${row.pack.license} · ${row.pack.note}</span></th>
      ${row.cells.map((cell) => `<td title="${cell.name ?? ''}">${cell.svg ?? '<span class="none">—</span>'}</td>`).join('')}
    </tr>`,
  )
  .join('')

const html = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 30px 34px; background: #eff1e8; color: #1b1f1c;
         font: 14px/1.35 "Segoe UI", system-ui, sans-serif; }
  h1 { margin: 0 0 6px; font-size: 21px; font-weight: 650 }
  p.sub { margin: 0 0 22px; color: #5b625c; font-size: 13px }
  table { border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 16px; overflow: hidden }
  th, td { padding: 11px 13px; text-align: center; border-bottom: 1px solid #e3e6dc }
  thead th { font-size: 12px; font-weight: 600; color: #5b625c; padding-bottom: 12px }
  tbody tr:last-child th, tbody tr:last-child td { border-bottom: 0 }
  th.pack { text-align: left; min-width: 220px; font-weight: 400 }
  th.pack b { display: block; font-size: 14.5px; font-weight: 650 }
  th.pack span { display: block; font-size: 11.5px; color: #7a8079; margin-top: 3px }
  td svg { display: block; margin: 0 auto }
  .none { color: #b9beb6; font-size: 13px }
  tr:nth-child(even) td { background: #fafbf7 }
</style>
<h1>Паки монохромных иконок — одни и те же понятия во всех наборах</h1>
<p class="sub">Размер 30 px, обводка приведена к 1.6 px. «—» — в наборе нет подходящей иконки.</p>
<table>
  <thead><tr><th class="pack">Набор</th>${head}</tr></thead>
  <tbody>${tableBody}</tbody>
</table>`

fs.writeFileSync('docs/icons/compare.html', html, 'utf8')

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1180, height: 400 }, deviceScaleFactor: 2 })
await page.setContent(html, { waitUntil: 'networkidle' })
await page.screenshot({ path: 'docs/icons/compare.png', fullPage: true })
await browser.close()

console.log('готово: docs/icons/compare.png')
