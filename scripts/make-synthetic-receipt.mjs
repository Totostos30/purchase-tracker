/**
 * Рисует синтетический чек (без QR) для проверки облачного OCR:
 * известные позиции и итог 310,05 ₽.
 */
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

await mkdir('samples/synthetic', { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 })

const rows = [
  ['Молоко 3,2%', '1.000 x 89,90', '89,90'],
  ['Хлеб Бородинский', '1.000 x 45,50', '45,50'],
  ['Сыр Гауда', '0.350 x 499,00', '174,65'],
]

await page.setContent(
  `<html><body style="margin:0;background:#fff;font-family:'DejaVu Sans',Arial,sans-serif;color:#111">
    <div style="width:700px;padding:24px 26px;box-sizing:border-box">
      <div style="text-align:center;font-size:26px;font-weight:700;letter-spacing:1px">ПЯТЁРОЧКА</div>
      <div style="text-align:center;font-size:16px;margin-top:4px">Магазин у дома</div>
      <div style="border-top:1px dashed #888;margin:18px 0"></div>
      ${rows
        .map(
          ([name, qty, sum]) => `
        <div style="display:flex;font-size:18px;line-height:1.7">
          <div style="flex:1">${name}</div>
          <div style="width:180px;text-align:right">${qty}</div>
          <div style="width:100px;text-align:right">${sum}</div>
        </div>`,
        )
        .join('')}
      <div style="border-top:1px dashed #888;margin:14px 0"></div>
      <div style="display:flex;font-size:22px;font-weight:700">
        <div style="flex:1">ИТОГ</div><div style="width:100px;text-align:right">310,05</div>
      </div>
      <div style="display:flex;font-size:18px;margin-top:8px">
        <div style="flex:1">БЕЗНАЛИЧНЫМИ</div><div style="width:100px;text-align:right">310,05</div>
      </div>
      <div style="font-size:16px;margin-top:16px">21.07.24 17:52</div>
      <div style="font-size:16px">ФН 7282440500175219</div>
      <div style="font-size:16px">ФД 153269</div>
      <div style="font-size:16px">ФПД 2250915181</div>
    </div>
  </body></html>`,
  { waitUntil: 'load' },
)

await page.screenshot({ path: 'samples/synthetic/simple-receipt.png' })
console.log('saved samples/synthetic/simple-receipt.png')
await browser.close()
