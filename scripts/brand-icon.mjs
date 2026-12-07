/**
 * Иконка приложения и виджет по мотиву «Чек и галочка».
 *
 * Собирает SVG-исходники (512, adaptive, монохром, виджет) и два листа превью:
 *   docs/brand/icon-app.png    — иконка в разных размерах и на фоне
 *   docs/brand/icon-widget.png — виджет 1×1 и мокап рабочего стола
 *
 * Запуск: node scripts/brand-icon.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const BASE = '#111712'
const ACCENT = '#63D6CB'
const ACCENT_DARK = '#0B1713'

/** Чек с оторванным низом: ровная рамка 5…19 по X, зубцы снизу */
const RECEIPT = 'M5 3.5H19V16l-3.5 1.6-3.5-1.6-3.5 1.6-3.5-1.6Z'
/** Галочка внутри чека */
const CHECK = 'M9 10.4l2 2 4-4.4'

/** Марка на прозрачном фоне: 24-сетка, штрих 2.2 для читаемости в 16 px */
function markSvg({ color = ACCENT, size = 24, stroke = 2.2, bg = 'none' } = {}) {
  const back = bg === 'none' ? '' : `<rect width="24" height="24" fill="${bg}"/>`
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${back}
    <path d="${RECEIPT}"/>
    <path d="${CHECK}"/>
  </svg>`
}

/** Плитка приложения: скруглённый квадрат + марка */
/** Границы марки в сетке 24 — считаются из путей, чтобы центрировать по рамке */
const MARK_BOX = { left: 5, top: 3.5, right: 19, bottom: 17.6 }
const MARK_DX = (24 - (MARK_BOX.right - MARK_BOX.left)) / 2 - MARK_BOX.left
const MARK_DY = (24 - (MARK_BOX.bottom - MARK_BOX.top)) / 2 - MARK_BOX.top

function appIcon({ size = 512, tile = BASE, mark = ACCENT, radius = 22, padding = 0.1, zoom = 1.22 } = {}) {
  const box = 512
  const inner = Math.round(box * (1 - padding * 2))
  const offset = (box - inner) / 2
  return `<svg viewBox="0 0 ${box} ${box}" width="${size}" height="${size}">
    <rect width="${box}" height="${box}" rx="${Math.round((box * radius) / 100)}" fill="${tile}"/>
    <g transform="translate(${offset} ${offset}) scale(${inner / 24}) translate(12 12) scale(${zoom}) translate(-12 -12) translate(${MARK_DX} ${MARK_DY})"
       fill="none" stroke="${mark}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
  </svg>`
}

/** Виджет 1×1: иконка приложения + плюс поверх */
function widgetSvg({ size = 112, badge = true } = {}) {
  return `<svg viewBox="0 0 112 112" width="${size}" height="${size}">
    <rect width="112" height="112" rx="26" fill="${BASE}"/>
    <g transform="translate(14 12) scale(3.5)" fill="none" stroke="${ACCENT}"
       stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="${RECEIPT}"/>
      <path d="${CHECK}"/>
    </g>
    ${
      badge
        ? `<!-- Плюс с тёмной обводкой: читается на марке и не выходит за плитку -->
           <g stroke-linecap="round">
             <path d="M88 78v20M78 88h20" stroke="${BASE}" stroke-width="9" fill="none"/>
             <path d="M88 78v20M78 88h20" stroke="${ACCENT}" stroke-width="4.5" fill="none"/>
           </g>`
        : ''
    }
  </svg>`
}

const outDir = path.join('docs', 'brand')
fs.mkdirSync(outDir, { recursive: true })

/* SVG-исходники */
fs.writeFileSync(path.join(outDir, 'icon-app-512.svg'), appIcon({ size: 512 }), 'utf8')
fs.writeFileSync(path.join(outDir, 'icon-app-teal-512.svg'), appIcon({ size: 512, tile: ACCENT, mark: ACCENT_DARK }), 'utf8')
fs.writeFileSync(
  path.join(outDir, 'icon-app-mono-512.svg'),
  appIcon({ size: 512, tile: '#FFFFFF', mark: '#111712' }),
  'utf8',
)
fs.writeFileSync(path.join(outDir, 'icon-mark.svg'), markSvg({ size: 192 }), 'utf8')
fs.writeFileSync(path.join(outDir, 'widget-1x1.svg'), widgetSvg({ size: 336 }), 'utf8')

const sizes = [512, 192, 96, 48, 32]

const iconsRow = (tile, mark, label) => `
  <div class="variant">
    <div class="stage dark">
      ${appIcon({ size: 168, tile, mark })}
    </div>
    <div class="sizes">
      ${sizes
        .map(
          (size) => `<div class="size"><div class="shot">${appIcon({ size, tile, mark, padding: 0 })}</div><span>${size}</span></div>`,
        )
        .join('')}
    </div>
    <p class="label">${label}</p>
  </div>`

const iconSheet = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:34px 38px 40px; background:#eff1e8; color:#1b1f1c; font:14px/1.4 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 6px; font-size:22px; font-weight:680 }
  p.sub { margin:0 0 26px; color:#5b625c; font-size:13px }
  .variant { background:#fff; border-radius:18px; padding:16px; }
  .variant + .variant { margin-top:16px }
  .stage { border-radius:16px; display:grid; place-items:center; padding:22px }
  .stage.dark { background:linear-gradient(160deg,#28302a,#0b0f0c) }
  .sizes { display:flex; gap:18px; align-items:flex-end; margin-top:18px }
  .size { display:flex; flex-direction:column; align-items:center; gap:6px }
  .size span { font-size:11px; color:#9aa196 }
  .shot { display:grid; place-items:center; min-width:32px; min-height:32px }
  .label { margin:12px 0 0; font-size:13px; color:#5b625c }
</style>
<h1>Сдача — иконка приложения</h1>
<p class="sub">Мотив «чек с галочкой». Ниже — три цветовых решения и проверка размеров от 512 до 32 px.</p>
${iconsRow(BASE, ACCENT, 'Основная: тёмная плитка, акцентная марка — сочетается с интерфейсом')}
${iconsRow(ACCENT, ACCENT_DARK, 'Инверсия: акцентная плитка — заметнее на пёстрых обоях')}
${iconsRow('#FFFFFF', '#111712', 'Монохром: для ч/б печати и уведомлений')}`

const widgetSheet = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:34px 38px 40px; background:#eff1e8; color:#1b1f1c; font:14px/1.4 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 6px; font-size:22px; font-weight:680 }
  p.sub { margin:0 0 26px; color:#5b625c; font-size:13px }
  .row { display:flex; gap:22px; flex-wrap:wrap; align-items:flex-start }
  .card { background:#fff; border-radius:18px; padding:18px; }
  .wall { border-radius:18px; padding:26px; display:grid; grid-template-columns:repeat(4,96px); gap:20px;
          background:linear-gradient(150deg,#2b3a32,#0a0f0c) ; justify-content:center }
  .cell { display:flex; flex-direction:column; align-items:center; gap:8px }
  .cell span { color:#cfd7cb; font-size:11px }
  .fake { width:96px; height:96px; border-radius:24px; background:#1c231e; border:1px solid #2e3a31 }
  .fake.accent { background:#7f8f83 }
  .label { margin:12px 0 0; font-size:13px; color:#5b625c; max-width:26ch }
</style>
<h1>Сдача — виджет «Новая трата»</h1>
<p class="sub">1×1, как иконка приложения: та же марка, поверх — плюс без кружка. Справа — как это выглядит на рабочем столе.</p>
<div class="row">
  <div class="card">
    <div style="width:168px;height:168px;display:grid;place-items:center">${widgetSvg({ size: 168 })}</div>
    <p class="label">Виджет 1×1: плитка с маркой и плюсом в правом нижнем углу. Плюс чуть выходит за границы марки — видно, что это действие.</p>
  </div>
  <div class="card">
    <div style="display:flex;gap:16px;align-items:flex-end">
      <div style="width:112px;height:112px;display:grid;place-items:center">${widgetSvg({ size: 112 })}</div>
      <div style="width:72px;height:72px;display:grid;place-items:center">${widgetSvg({ size: 72, badge: false })}</div>
    </div>
    <p class="label">Проверка размеров: 112 px (реальная клетка на телефоне) и 72 px — плюс можно не рисовать, если марка уже узнаваема.</p>
  </div>
  <div class="card">
    <div class="wall">
      <div class="cell"><div class="fake accent"></div><span>Другое</span></div>
      <div class="cell">${widgetSvg({ size: 96 })}<span>Новая трата</span></div>
      <div class="cell">${appIcon({ size: 96, tile: BASE, mark: ACCENT, padding: 0 })}<span>Сдача</span></div>
      <div class="cell"><div class="fake accent"></div><span>Другое</span></div>
    </div>
    <p class="label">На рабочем столе: виджет и иконка отличаются только плюсом — визуально это одна семья.</p>
  </div>
</div>`

fs.writeFileSync(path.join(outDir, 'icon-app.html'), iconSheet, 'utf8')
fs.writeFileSync(path.join(outDir, 'icon-widget.html'), widgetSheet, 'utf8')

const browser = await chromium.launch()
for (const [html, file, width] of [
  [iconSheet, 'icon-app.png', 760],
  [widgetSheet, 'icon-widget.png', 1120],
]) {
  const page = await browser.newPage({ viewport: { width, height: 700 }, deviceScaleFactor: 2 })
  await page.setContent(html, { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(outDir, file), fullPage: true })
  await page.close()
}
await browser.close()

console.log('svg и листы готовы:', outDir)
