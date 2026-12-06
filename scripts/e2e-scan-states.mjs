/**
 * Состояния сканирования и настроек:
 *  1) облако упало, модель не скачана → быстрый понятный текст, а не «вечное распознавание»;
 *  2) после загрузки модели статус не сбрасывается при переходе по вкладкам.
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

/* ─── 1. Авто-режим без скачанной модели ─────────────────────────────── */
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await context.route('**/api.ocr.space/**', (route) => route.abort('failed'))
  const page = await context.newPage()
  await page.goto(`${base}/#/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Добавить покупку' }).click()
  await page.waitForTimeout(300)
  await page.getByRole('dialog').getByRole('button', { name: /Скан чека/ }).click()
  await page.waitForTimeout(300)

  const started = Date.now()
  await page.getByRole('dialog').locator('input[type=file]').first().setInputFiles('samples/synthetic/simple-receipt.png')

  const errorText = page.getByRole('dialog').locator('[role="status"]')
  await errorText.waitFor({ state: 'visible', timeout: 40000 }).catch(() => {})
  // ждём именно сообщение об ошибке/подсказку
  let body = ''
  for (let i = 0; i < 40; i++) {
    body = await page.getByRole('dialog').innerText().catch(() => '')
    if (/не скачана|Не удалось|не сработало|лимит/i.test(body)) break
    await page.waitForTimeout(500)
  }
  const seconds = Math.round((Date.now() - started) / 1000)
  check('без модели ошибка появляется быстро', seconds <= 40, `${seconds} с`)
  check('и объясняет, что делать', /не скачана|Скачать модель|не сработало/i.test(body), body.replace(/\s+/g, ' ').slice(0, 110))
  await context.close()
}

/* ─── 2. Статус модели переживает переход по вкладкам ──────────────────── */
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto(`${base}/#/settings`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)

  await page.getByRole('button', { name: /Скачать модель/ }).click()
  await page.getByRole('button', { name: /Модель скачана/ }).waitFor({ state: 'visible', timeout: 240000 }).catch(() => {})
  check('модель скачалась', (await page.getByRole('button', { name: /Модель скачана/ }).count()) > 0)

  // уходим на другую вкладку и возвращаемся
  await page.getByRole('button', { name: /История/ }).first().click()
  await page.waitForTimeout(600)
  await page.goto(`${base}/#/settings`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)

  const afterReturn = await page.locator('main').innerText()
  check('статус «Модель скачана» не сбрасывается', /Модель скачана/.test(afterReturn), afterReturn.replace(/\s+/g, ' ').slice(0, 90))
  await context.close()
}

await browser.close()
console.log(`\n${failures === 0 ? 'Состояния работают' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
