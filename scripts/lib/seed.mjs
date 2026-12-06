/** Загружает демо-данные через интерфейс, чтобы скриншоты/аудит были на реальных данных. */
export async function seedViaUi(page, base) {
  await page.goto(`${base}/#/settings`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(300)
  const button = page.getByRole('button', { name: /Загрузить демо-данные/ })
  if ((await button.count()) === 0) {
    console.log('! демо-панель не найдена (не дев-сборка?) — снимаю пустые состояния')
    return false
  }
  await button.first().click()
  await page.waitForTimeout(700)
  return true
}
