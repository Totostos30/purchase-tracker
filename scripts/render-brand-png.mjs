/** Рендерит иконку приложения в PNG без фона, чтобы проверить центровку марки. */
import fs from 'node:fs'
import { chromium } from '@playwright/test'

const source = fs.readFileSync('docs/brand/icon-app-512.svg', 'utf8')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 })
await page.setContent(`<body style="margin:0;background:transparent">${source}</body>`)
await page.screenshot({ path: 'docs/brand/icon-app-512.png', omitBackground: true })
await browser.close()
console.log('готово: docs/brand/icon-app-512.png')
