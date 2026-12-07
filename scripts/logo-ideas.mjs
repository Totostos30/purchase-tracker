/**
 * 30 идей логотипа для «Сдачи».
 *
 * Иконки 24×24, штрих 1.75 — тот же язык, что у Lucide в приложении.
 * Рисуем в акценте #63D6CB на тёмном фоне #111712, плюс проверяем на 24 px.
 *
 * Запуск: node scripts/logo-ideas.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

/** Внутренность каждой иконки: stroke-разметка без fill, кроме монет */
const IDEAS = [
  // ── A. Чек ────────────────────────────────────────────────────────────
  { group: 'Чек', name: 'Чек с надрывом', body: `<path d="M6 3h9l4 4v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M9 12h6M9 16h4"/>` },
  { group: 'Чек', name: 'Чек-пунктир', body: `<path d="M5 4v16M9 4v16M13 4v16M17 4v16M21 4v16"/>` },
  { group: 'Чек', name: 'Чек и галочка', body: `<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 9l2 2 4-4"/>` },
  { group: 'Чек', name: 'Чек с монетой', body: `<path d="M5 4h9l5 5v11H5V4Z"/><circle cx="12" cy="14" r="3.2"/>` },
  { group: 'Чек', name: 'Сложенный чек', body: `<path d="M7 3h10v7l-5 3 5 3v5H7V3Z"/><path d="M7 10h10M7 16h10"/>` },
  { group: 'Чек', name: 'Лента чека', body: `<path d="M5 6h14M5 10h14M5 14h14M5 18h14"/><path d="M5 3v18M19 3v18"/>` },

  // ── B. Монета и сдача ────────────────────────────────────────────────
  { group: 'Монета', name: 'Монета с вырезом', body: `<circle cx="12" cy="12" r="8.5"/><path d="M9 12h6"/>` },
  { group: 'Монета', name: 'Две монеты', body: `<circle cx="9" cy="10" r="5.5"/><circle cx="15" cy="15" r="5.5"/>` },
  { group: 'Монета', name: 'Монета со стрелкой', body: `<circle cx="12" cy="12" r="8"/><path d="M8 12h7M12 9l3 3-3 3"/>` },
  { group: 'Монета', name: 'Монета и копилка', body: `<path d="M4 12a8 8 0 0 1 16 0v6H4v-6Z"/><path d="M12 4v4M9 12h6"/>` },
  { group: 'Монета', name: 'Монета с процентом', body: `<circle cx="12" cy="12" r="8.5"/><path d="M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01"/>` },
  { group: 'Монета', name: 'Стопка монет', body: `<ellipse cx="12" cy="8" rx="7" ry="2.6"/><path d="M5 8v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V8"/><path d="M5 12v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-4"/>` },

  // ── C. Буква «С» ─────────────────────────────────────────────────────
  { group: 'Буква С', name: 'С-квитанция', body: `<path d="M17 6a6 6 0 1 0 0 12"/><path d="M8 9h5M8 12h6M8 15h4"/>` },
  { group: 'Буква С', name: 'С-спираль', body: `<path d="M16.5 5.5a7.5 7.5 0 1 0 0 13"/><path d="M13.5 8.5a4.5 4.5 0 1 0 0 7"/>` },
  { group: 'Буква С', name: 'С из двух дуг', body: `<path d="M15 5a8 8 0 0 0 0 14"/><path d="M11 8a4.5 4.5 0 0 0 0 8"/>` },
  { group: 'Буква С', name: 'Пунктирная С', body: `<path d="M16 6a7 7 0 1 0 0 12" stroke-dasharray="2.5 2.5"/>` },
  { group: 'Буква С', name: 'С-монета', body: `<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5a5 5 0 1 0 0 7"/>` },
  { group: 'Буква С', name: 'С с галочкой', body: `<path d="M17 6a6.5 6.5 0 1 0 0 12"/><path d="M13 12l2 2 3-3"/>` },

  // ── D. Геометрия ─────────────────────────────────────────────────────
  { group: 'Геометрия', name: 'Круг с вырезом', body: `<path d="M12 3a9 9 0 1 0 9 9"/><path d="M21 12l-4-4M21 12l-4 4"/>` },
  { group: 'Геометрия', name: 'Диагональ и квадрат', body: `<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M4 20L20 4"/>` },
  { group: 'Геометрия', name: 'Шеврон-черепок', body: `<path d="M6 4l6 6 6-6"/><path d="M6 12l6 6 6-6"/>` },
  { group: 'Геометрия', name: 'Спираль-квитанция', body: `<path d="M12 3a9 9 0 1 1-9 9h6a3 3 0 1 0 3-3"/>` },
  { group: 'Геометрия', name: 'Два треугольника', body: `<path d="M12 3l7 8H5l7-8Z"/><path d="M12 13l7 8H5l7-8Z"/>` },
  { group: 'Геометрия', name: 'Круг из чёрточек', body: `<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="3"/>` },

  // ── E. Сумма и данные ────────────────────────────────────────────────
  { group: 'Данные', name: 'Столбики', body: `<path d="M5 19v-5M10 19V9M15 19v-7M20 19V5"/>` },
  { group: 'Данные', name: 'График-галочка', body: `<path d="M4 18l5-6 4 3 6-8"/><path d="M15 7h5v5"/>` },
  { group: 'Данные', name: 'Плюс в чеке', body: `<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M12 8v8M8 12h8"/>` },
  { group: 'Данные', name: 'Кошелёк', body: `<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z"/><path d="M20 11h-4a2 2 0 0 0 0 4h4"/>` },
  { group: 'Данные', name: 'Тег с ценой', body: `<path d="M4 4h8l8 8-8 8-8-8V4Z"/><circle cx="8.5" cy="8.5" r="1.6"/>` },
  { group: 'Данные', name: 'Корзина-чек', body: `<path d="M4 5h3l2.5 9h8L20 8H8"/><circle cx="10" cy="18.5" r="1.4"/><circle cx="16" cy="18.5" r="1.4"/>` },
]

const ACCENT = '#63D6CB'
const BASE = '#111712'
const MUTED = '#8f9a91'

function iconSvg(body, { size = 24, color = ACCENT, stroke = 1.75 } = {}) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
}

/* Сохраняем каждый вариант отдельным SVG, как просит скилл */
const outDir = path.join('docs', 'logo', 'ideas')
fs.mkdirSync(outDir, { recursive: true })
for (const [index, idea] of IDEAS.entries()) {
  const number = String(index + 1).padStart(2, '0')
  const file = path.join(outDir, `${number}-${idea.group}-${idea.name}.svg`)
  fs.writeFileSync(
    file,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="192" height="192" role="img" aria-labelledby="t d">
  <title id="t">Сдача — ${idea.name}</title>
  <desc id="d">${idea.group}: ${idea.name}</desc>
  <rect width="24" height="24" rx="5" fill="${BASE}"/>
  <g transform="translate(0 0)" fill="none" stroke="${ACCENT}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
    ${idea.body}
  </g>
</svg>`,
    'utf8',
  )
}

/* Лист сравнения: 6 · 5, каждый — на тёмной плитке, плюс строка 24 px */
const cells = IDEAS.map((idea, index) => {
  const number = String(index + 1).padStart(2, '0')
  return `<figure class="cell">
    <div class="tile" style="background:${BASE}">${iconSvg(idea.body, { size: 56, stroke: 1.6 })}</div>
    <figcaption>
      <span class="num">${number}</span>
      <span class="name">${idea.name}</span>
      <span class="group">${idea.group}</span>
    </figcaption>
    <div class="row">
      <span class="small" style="background:${BASE}">${iconSvg(idea.body, { size: 24, stroke: 2 })}</span>
      <span class="small light-icon">${iconSvg(idea.body, { size: 24, stroke: 2, color: '#111712' })}</span>
      <span class="small" style="background:#f2f5ee">${iconSvg(idea.body, { size: 16, stroke: 2.2, color: '#111712' })}</span>
    </div>
  </figure>`
}).join('\n')

const html = `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 34px 38px; background: #eff1e8; color: #1b1f1c;
         font: 14px/1.35 "Segoe UI", system-ui, sans-serif; }
  h1 { margin: 0 0 4px; font-size: 22px; font-weight: 680 }
  p.sub { margin: 0 0 26px; color: #5b625c; font-size: 13px }
  .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 18px 16px }
  .cell { margin: 0; background: #fff; border-radius: 16px; padding: 12px 12px 10px; display: flex; flex-direction: column; gap: 8px }
  .tile { border-radius: 16px; aspect-ratio: 1; display: grid; place-items: center }
  figcaption { display: flex; flex-direction: column; gap: 1px; min-height: 44px }
  .num { font-size: 11px; color: #9aa196; letter-spacing: .04em }
  .name { font-size: 13px; font-weight: 600; line-height: 1.2 }
  .group { font-size: 11px; color: #7a8079 }
  .row { display: flex; gap: 6px; align-items: center }
  .small { border-radius: 7px; display: grid; place-items: center; width: 34px; height: 34px }
  .light-icon { background: #fff; border: 1px solid #e3e6dc }
</style>
<h1>Сдача — 30 идей логотипа</h1>
<p class="sub">Один штрих 1.75, акцент #63D6CB на тёмном #111712. Внизу каждой карточки проверка мелкого размера: 24 px на тёмном, 24 px в один цвет, 16 px на светлом.</p>
<div class="grid">
${cells}
</div>`

fs.mkdirSync(path.join('docs', 'logo'), { recursive: true })
fs.writeFileSync(path.join('docs', 'logo', 'ideas.html'), html, 'utf8')

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 })
await page.setContent(html, { waitUntil: 'networkidle' })
await page.screenshot({ path: path.join('docs', 'logo', 'ideas.png'), fullPage: true })
await browser.close()

console.log(`концептов: ${IDEAS.length}`)
console.log(`svg: ${outDir}`)
console.log('лист: docs/logo/ideas.png')
