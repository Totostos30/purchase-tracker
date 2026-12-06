/**
 * Сканирование: если ИИ-сервис недоступен, пользователь получает понятное
 * сообщение, а не «вечное распознавание».
 * Запуск: node scripts/e2e-scan-states.mjs
 */
import { chromium } from '@playwright/test'

const base = process.env.URL ?? 'http://127.0.0.1:5179'
const browser = await chromium.launch()

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
})
await context.addInitScript(() => {
  localStorage.setItem('pt.aiKey', 'test-key')
  localStorage.setItem('pt.aiModel', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning')
})
await context.route('**/anymodel.org/v1/chat/completions', (route) => route.abort('failed'))
const page = await context.newPage()
await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(300)
await page.getByRole('dialog').getByRole('button', { name: /Сканировать чек/ }).click()
await page.waitForTimeout(300)

const started = Date.now()
await page.getByRole('dialog').locator('input[type=file]').first().setInputFiles('samples/synthetic/simple-receipt.png')

let body = ''
for (let i = 0; i < 40; i++) {
  body = await page.getByRole('dialog').innerText().catch(() => '')
  if (/Нет связи|не удалось|Не удалось|лимит|ключ|anymodel/i.test(body)) break
  await page.waitForTimeout(500)
}
const seconds = Math.round((Date.now() - started) / 1000)
check('ошибка ИИ появляется быстро', seconds <= 40, `${seconds} с`)
check('и объясняет причину', /Нет связи|Не удалось|лимит|ключ/i.test(body), body.replace(/\s+/g, ' ').slice(0, 110))

await browser.close()
console.log(`\n${failures === 0 ? 'Состояния работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
