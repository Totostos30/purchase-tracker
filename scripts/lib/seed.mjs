/** Наполняет базу демо-данными через тестовый хук (?dev=1), без кнопки в интерфейсе. */
export async function seedViaUi(page, base) {
  await page.goto(`${base}/?dev=1#/settings`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)

  const seeded = await page.evaluate(async () => {
    const hook = window.__seedDemo
    if (!hook) return false
    await hook()
    return true
  })

  if (!seeded) {
    console.log('! тестовый хук не найден (нужен дев-режим или ?dev=1) — снимаю пустые состояния')
    return false
  }

  await page.waitForTimeout(700)
  return true
}
