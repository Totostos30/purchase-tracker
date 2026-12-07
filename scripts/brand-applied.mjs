/** Лист «как это выглядит в системе»: реальные PNG, которые попали в APK. */
import fs from 'node:fs'
import { chromium } from '@playwright/test'

const icon = fs.readFileSync('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png').toString('base64')
const round = fs.readFileSync('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png').toString('base64')
const widget = fs.readFileSync('android/app/src/main/res/drawable-xxxhdpi/ic_widget_logo.png').toString('base64')
const splash = fs.readFileSync('android/app/src/main/res/drawable-port-xxhdpi/splash.png').toString('base64')

const html = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:32px 36px; background:#eff1e8; color:#1b1f1c; font:14px/1.45 "Segoe UI",system-ui,sans-serif }
  h1 { margin:0 0 4px; font-size:21px; font-weight:680 }
  p.sub { margin:0 0 24px; color:#5b625c; font-size:13px }
  .row { display:flex; gap:18px; flex-wrap:wrap; align-items:flex-start }
  .card { background:#fff; border-radius:16px; padding:16px; }
  .wall { display:grid; grid-template-columns:repeat(4,92px); gap:18px; padding:22px; border-radius:16px;
          background:linear-gradient(150deg,#2b3a32,#0a0f0c); justify-content:center }
  .cell { display:flex; flex-direction:column; align-items:center; gap:7px }
  .cell span { font-size:11px; color:#cfd7cb }
  .fake { width:88px; height:88px; border-radius:22px; background:#1c231e; border:1px solid #2e3a31 }
  img.icon { width:88px; height:88px; border-radius:22px; display:block }
  img.round { width:88px; height:88px; display:block }
  img.widget { width:88px; height:88px; border-radius:22px; display:block }
  .caption { margin:10px 0 0; color:#5b625c; font-size:12.5px; max-width:24ch }
  .splash { width:220px; border-radius:16px; overflow:hidden; display:block }
</style>
<h1>Сдача — иконка, виджет и сплэш в APK</h1>
<p class="sub">Это не макеты: ниже реальные PNG, которые упакованы в сборку.</p>
<div class="row">
  <div class="card">
    <div class="wall">
      <div class="cell"><div class="fake"></div><span>Другое</span></div>
      <div class="cell"><img class="widget" src="data:image/png;base64,${widget}" alt="виджет"><span>Новая трата</span></div>
      <div class="cell"><img class="icon" src="data:image/png;base64,${icon}" alt="иконка"><span>Сдача</span></div>
      <div class="cell"><div class="fake"></div><span>Другое</span></div>
    </div>
    <p class="caption">Рабочий стол: виджет и иконка — одна семья, отличаются плюсом.</p>
  </div>
  <div class="card">
    <div style="display:flex;gap:16px;align-items:center">
      <img class="icon" src="data:image/png;base64,${icon}" alt="иконка">
      <img class="round" src="data:image/png;base64,${round}" alt="круглая">
    </div>
    <p class="caption">Иконка приложения: квадратная и круглая (для лаунчеров с круглыми иконками).</p>
  </div>
  <div class="card">
    <img class="splash" src="data:image/png;base64,${splash}" alt="сплэш">
    <p class="caption">Экран запуска: тёмный фон и марка по центру.</p>
  </div>
</div>`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1080, height: 700 }, deviceScaleFactor: 2 })
await page.setContent(html, { waitUntil: 'networkidle' })
await page.screenshot({ path: 'docs/brand/applied.png', fullPage: true })
await browser.close()
console.log('готово: docs/brand/applied.png')
