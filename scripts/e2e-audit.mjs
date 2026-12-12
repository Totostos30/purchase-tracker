/**
 * Полный аудит поведения: деньги, статистика, настройки, целостность данных,
 * граничные случаи. Запуск: node scripts/e2e-audit.mjs
 */
import { chromium } from '@playwright/test'

const base = process.env.URL ?? 'http://127.0.0.1:5179'
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
  acceptDownloads: true,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e.message)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) failures++
}
const dbAll = (store) =>
  page.evaluate(async (name) => {
    const req = indexedDB.open('purchase-tracker')
    const db = await new Promise((res) => {
      req.onsuccess = () => res(req.result)
    })
    const tx = db.transaction(name).objectStore(name)
    return new Promise((res) => {
      const r = tx.getAll()
      r.onsuccess = () => res(r.result)
    })
  }, store)
const go = async (hash) => {
  await page.goto(`${base}/#${hash}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
}

// ─── A. Пустая база: пустые состояния, а не «нет данных» ──────────────────
await go('/')
const emptyText = await page.locator('main').innerText()
check('пустая история показывает приглашение', /Пока пусто/i.test(emptyText), emptyText.replace(/\s+/g, ' ').slice(0, 60))
check('в пустой базе есть категории', (await dbAll('categories')).length >= 18, String((await dbAll('categories')).length))

// Чипы фильтра должны покрывать ВСЕ категории из истории, а не «топ-6»
await go('/settings')
await page.evaluate(async () => {
  await window.__seedDemo?.()
})
await page.waitForTimeout(900)

// Добавляем траты ещё в три категории, которых в демо нет
await page.evaluate(async () => {
  const db = await new Promise((resolve) => {
    const req = indexedDB.open('purchase-tracker')
    req.onsuccess = () => resolve(req.result)
  })
  const extra = ['exp-transport', 'exp-health', 'exp-care']
  const day = new Date().toLocaleDateString('sv')
  await new Promise((resolve) => {
    const tx = db.transaction('entries', 'readwrite')
    extra.forEach((categoryId, index) => {
      tx.objectStore('entries').put({
        id: 'filter-extra-' + index,
        kind: 'expense',
        amountCents: 1000 + index,
        date: day,
        createdAt: Date.now() + index,
        updatedAt: Date.now() + index,
        categoryId,
        title: 'Покупка ' + categoryId,
        source: 'manual',
      })
    })
    tx.oncomplete = () => resolve(null)
    tx.onerror = () => resolve(null)
  })
  db.close()
})

await go('/')
const chips = await page.evaluate(() => {
  // Ряд категорий: фильтр помечен aria-label, группы — отдельный ряд
  const list = document.querySelector('[aria-label="Фильтр по категориям"]')
  return [...(list?.querySelectorAll('button') ?? [])].map((el) => el.textContent?.trim() ?? '')
})
const usedCategories = await page.evaluate(async () => {
  const db = await new Promise((resolve) => {
    const req = indexedDB.open('purchase-tracker')
    req.onsuccess = () => resolve(req.result)
  })
  const entries = await new Promise((resolve) => {
    const r = db.transaction('entries').objectStore('entries').getAll()
    r.onsuccess = () => resolve(r.result)
  })
  db.close()
  return new Set(entries.filter((e) => e.kind === 'expense' && e.categoryId).map((e) => e.categoryId)).size
})
check(
  'в фильтре истории все категории, а не только частые',
  chips.length === usedCategories + 1,
  `чипов: ${chips.length} (с «Все»), категорий: ${usedCategories}`,
)

// Крестик очистки в поиске истории
const searchInput = page.getByLabel('Поиск по истории')
await searchInput.fill('Покупка')
await page.waitForTimeout(300)
const clearSearch = page.getByRole('button', { name: 'Очистить поиск' })
check('в поиске есть крестик очистки', (await clearSearch.count()) === 1)
await clearSearch.click()
await page.waitForTimeout(300)
check('крестик очищает поиск', (await searchInput.inputValue()) === '', await searchInput.inputValue())
check('крестик исчез после очистки', (await clearSearch.count()) === 0)

// Возвращаем чистую базу для остальных проверок
await go('/settings')
await page.evaluate(async () => {
  await window.__clearAll?.()
})
await page.waitForTimeout(600)
await go('/')

// ─── B. Покупки: суммы, даты, защита от дублей ────────────────────────────
async function addPurchase(amountDigits, name, dateChip) {
  await page.getByRole('button', { name: 'Добавить покупку' }).click()
  await page.waitForTimeout(400)
  const d = page.getByRole('dialog')
  // ввод обычной клавиатурой: копейки через запятую не нужны — «12345» = 12 345 ₽
  await d.getByLabel('Сумма покупки').fill(amountDigits)
  if (dateChip) await d.getByRole('button', { name: dateChip }).click()
  if (name) await d.getByPlaceholder('Молоко, обед, метро…').fill(name)
  await d.getByRole('button', { name: /^(Добавить|Сохранить)/ }).click()
  await page.waitForTimeout(700)
}

await addPurchase('12345', 'Тест-магазин')
let entries = await dbAll('entries')
check('покупка сохранена в копейках', entries.some((e) => e.amountCents === 1234500), String(entries.map((e) => e.amountCents)))
check('покупка привязана к сегодняшней дате', entries[0]?.date === new Date().toISOString().slice(0, 10) || entries[0]?.date === (await page.evaluate(() => new Date().toLocaleDateString('sv'))), entries[0]?.date)

await addPurchase('100', 'Вчерашний магазин', 'Вчера')
const yesterday = await page.evaluate(() => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('sv')
})
entries = await dbAll('entries')
check('покупка «вчера» попала во вчерашний день', entries.some((e) => e.date === yesterday), yesterday)

// Защита от двойного сохранения: жмём Сохранить дважды быстро
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
const d2 = page.getByRole('dialog')
await d2.getByLabel('Сумма покупки').fill('77')
const saveBtn = d2.getByRole('button', { name: /^Добавить/ })
await saveBtn.click()
await page.waitForTimeout(120)
await saveBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(700)
const dup = (await dbAll('entries')).filter((e) => e.amountCents === 7700)
check('двойной тап не создаёт вторую покупку', dup.length === 1, `записей: ${dup.length}`)

// Черновик: случайно закрыли заполненную форму — 10 секунд можно вернуться
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
let draftDialog = page.getByRole('dialog')
await draftDialog.getByLabel('Сумма покупки').fill('321')
await draftDialog.getByPlaceholder('Молоко, обед, метро…').fill('Черновик')
await draftDialog.getByRole('button', { name: 'Закрыть' }).click()

// Тап сразу после закрытия: уходящая подложка не должна перехватывать нажатие
const arrowBox = await page.getByRole('button', { name: 'Вернуться к черновику' }).boundingBox()
if (arrowBox) {
  await page.mouse.click(arrowBox.x + arrowBox.width / 2, arrowBox.y + arrowBox.height / 2)
}
await page.waitForTimeout(600)
check('возврат срабатывает сразу после закрытия', (await page.getByRole('dialog').count()) === 1)
draftDialog = page.getByRole('dialog')
const restoredAmountInput = draftDialog.getByLabel('Сумма покупки')
const restoredAmount = await restoredAmountInput.inputValue()
check('черновик восстановлен', restoredAmount.replace(/\s/g, '').startsWith('321'), restoredAmount)

// Второе закрытие тоже оставляет черновик (Escape, как системный «назад»)
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
const restoreButton = page.getByRole('button', { name: 'Вернуться к черновику' })
const dismissButton = page.getByRole('button', { name: 'Сбросить черновик' })
check(
  'крестик таббара оставляет возврат к черновику',
  (await restoreButton.count()) === 1 && (await dismissButton.count()) === 1,
)
await dismissButton.click()
await page.waitForTimeout(400)
check(
  'крестик сбрасывает черновик',
  (await page.getByRole('button', { name: 'Добавить покупку' }).count()) === 1,
)

// Проверка чека: закрыли и вернулись так же
await page.evaluate(async () => {
  await window.__seedReceiptDraft?.()
})
await page.waitForTimeout(700)
check('экран проверки чека открылся', (await page.getByRole('dialog').count()) === 1)
await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click()
await page.waitForTimeout(500)
check(
  'закрытая проверка предлагает вернуться',
  (await page.getByRole('button', { name: 'Вернуться к черновику' }).count()) === 1,
)
await page.getByRole('button', { name: 'Вернуться к черновику' }).click()
await page.waitForTimeout(600)
check('проверка чека открылась снова', (await page.getByRole('dialog').count()) === 1)
await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Сбросить черновик' }).click()
await page.waitForTimeout(400)
check(
  'после сброса чека снова доступен плюс',
  (await page.getByRole('button', { name: 'Добавить покупку' }).count()) === 1,
)

// Сумма 0 не даёт сохранить
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
const d3 = page.getByRole('dialog')
check('пустая сумма блокирует сохранение', await d3.getByRole('button', { name: /^Добавить/ }).isDisabled())
await d3.getByRole('button', { name: 'Закрыть' }).click()
await page.waitForTimeout(300)

// ─── C. Деньги: доход, копилка, долг ─────────────────────────────────────
await go('/money')
const moneyText = await page.locator('main').innerText()
check('экран «Деньги» открылся с сегментами', /Доходы/.test(moneyText) && /Накопления/.test(moneyText))

// C1. Доход
await page.getByRole('button', { name: /Добавить доход/ }).first().click()
await page.waitForTimeout(500)
let dlg = page.getByRole('dialog')
const amountInput = dlg.locator('input').first()
await amountInput.fill('8000')
await dlg.getByRole('button', { name: /Стипендия/ }).first().click().catch(() => {})
await dlg.getByRole('button', { name: /Сохранить|Добавить|Начислить/ }).first().click()
await page.waitForTimeout(800)
let incomes = (await dbAll('entries')).filter((e) => e.kind === 'income')
check('доход 8 000 ₽ сохранён', incomes.some((e) => e.amountCents === 800000), String(incomes.map((i) => i.amountCents)))

// C2. Копилка
await page.getByRole('tab', { name: 'Накопления' }).click().catch(async () => {
  await page.getByText('Накопления', { exact: true }).click()
})
await page.waitForTimeout(500)
const saveTabText = await page.locator('main').innerText()
if (/Копилок нет/.test(saveTabText)) {
  await page.getByRole('button', { name: /Создать|Добавить/ }).first().click()
  await page.waitForTimeout(500)
  dlg = page.getByRole('dialog')
  await dlg.getByPlaceholder('Например, На билет').fill('На ноутбук')
  await dlg.locator('input[inputmode="decimal"]').first().fill('60000')
  await dlg.getByRole('button', { name: /Создать|Сохранить|Добавить/ }).first().click()
  await page.waitForTimeout(800)
}
let pots = await dbAll('pots')
check('копилка создана', pots.length >= 1, String(pots.length))

// Правка копилки: название, эмодзи, цвет и цель меняются
if (pots.length > 0) {
  await page.getByRole('button', { name: /Изменить копилку/ }).first().click()
  await page.waitForTimeout(500)
  const editDlg = page.getByRole('dialog')
  await editDlg.getByPlaceholder('Например, На билет').fill('На велосипед')
  await editDlg.getByRole('button', { name: 'Иконка bike' }).click()
  await editDlg.getByRole('button', { name: 'Цвет #2f7d5a' }).click()
  await editDlg.locator('input[inputmode="decimal"]').first().fill('25000')
  await editDlg.getByRole('button', { name: /^Сохранить/ }).click()
  await page.waitForTimeout(800)

  pots = await dbAll('pots')
  const edited = pots[0]
  check('название копилки изменилось', edited?.title === 'На велосипед', String(edited?.title))
  check('иконка и цвет копилки изменились', edited?.icon === 'bike' && edited?.color === '#2f7d5a', `${edited?.icon} ${edited?.color}`)
  check('цель копилки изменилась', edited?.targetCents === 2500000, String(edited?.targetCents))
  const cardText = (await page.locator('main').innerText()).replace(/[\u00a0\u202f]/g, ' ')
  check('карточка показывает новую цель', /25 000/.test(cardText), cardText.replace(/\s+/g, ' ').slice(0, 90))
}

if (pots.length > 0) {
  const potId = pots[0].id
  await page.getByRole('button', { name: /Отложить/ }).first().click()
  await page.waitForTimeout(500)
  dlg = page.getByRole('dialog')
  await dlg.locator('input[inputmode="decimal"]').first().fill('1000')
  await dlg.getByRole('button', { name: /Отложить|Сохранить|Добавить/ }).first().click()
  await page.waitForTimeout(800)
  let moves = (await dbAll('entries')).filter((e) => e.potId === potId)
  check('пополнение копилки записано', moves.some((e) => e.kind === 'save_in' && e.amountCents === 100000), String(moves.length))

  // Попытка снять больше, чем есть
  await page.getByRole('button', { name: /Снять/ }).first().click()
  await page.waitForTimeout(500)
  dlg = page.getByRole('dialog')
  await dlg.locator('input[inputmode="decimal"]').first().fill('99999')
  const confirmBtn = dlg.getByRole('button', { name: /Снять|Сохранить|Добавить/ }).first()
  const disabled = await confirmBtn.isDisabled().catch(() => false)
  if (!disabled) await confirmBtn.click()
  await page.waitForTimeout(700)
  moves = (await dbAll('entries')).filter((e) => e.potId === potId && e.kind === 'save_out')
  check('снять больше баланса нельзя', moves.every((m) => m.amountCents <= 100000), `save_out: ${moves.length}`)
  const sheetText = await page.getByRole('dialog').innerText().catch(() => '')
  check(
    'при попытке превысить баланс видно объяснение',
    disabled || /больше|не хватает|баланс|доступно/i.test(sheetText),
    sheetText.replace(/\s+/g, ' ').slice(0, 80),
  )
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click().catch(() => {})
  await page.waitForTimeout(300)
}

// C3. Долг с частичным возвратом
await page.getByRole('tab', { name: 'Долги' }).click().catch(async () => {
  await page.getByText('Долги', { exact: true }).click()
})
await page.waitForTimeout(500)
if (/Долгов нет/.test(await page.locator('main').innerText())) {
  await page.getByRole('button', { name: /Добавить долг/ }).first().click()
  await page.waitForTimeout(500)
  dlg = page.getByRole('dialog')
  await dlg.getByPlaceholder('Имя').fill('Кирилл')
  await dlg.locator('input[inputmode="decimal"]').first().fill('5000')
  await dlg.getByRole('button', { name: /Добавить долг/ }).first().click()
  await page.waitForTimeout(800)
}
const loans = await dbAll('loans')
check('долг создан', loans.length >= 1, String(loans.length))
if (loans.length > 0) {
  const loan = loans[0]
  check('выдача долга отражена в ленте', (await dbAll('entries')).some((e) => e.loanId === loan.id && e.kind === 'loan_out'), loan.person)

  // Частичный возврат 2 000 из 5 000
  await page.getByRole('button', { name: /Вернуть часть/ }).first().click()
  await page.waitForTimeout(500)
  dlg = page.getByRole('dialog')
  await dlg.locator('input[inputmode="decimal"]').first().fill('2000')
  await dlg.getByRole('button', { name: /Записать возврат/ }).first().click()
  await page.waitForTimeout(800)
  const backs = (await dbAll('entries')).filter((e) => e.loanId === loan.id && e.kind === 'loan_out_back')
  check('частичный возврат записан', backs.some((b) => b.amountCents === 200000), `возвратов: ${backs.length}`)

  // Остаток должен уменьшиться и остаться открытым
  const loanAfter = (await dbAll('loans')).find((l) => l.id === loan.id)
  check('остаток долга 3 000 ₽', loanAfter?.status === 'open', `status: ${loanAfter?.status}`)
  const debtsText = await page.locator('main').innerText()
  check('на экране показан остаток, а не вся сумма', /3\s?000/.test(debtsText), debtsText.replace(/\s+/g, ' ').slice(0, 100))
}

// ─── D. Статистика ───────────────────────────────────────────────────────
await go('/stats')
const statsText = await page.locator('main').innerText()
check('статистика считает расходы', /Расход|расход/.test(statsText), statsText.replace(/\s+/g, ' ').slice(0, 70))
const totals = await page.evaluate(async () => {
  const req = indexedDB.open('purchase-tracker')
  const db = await new Promise((res) => {
    req.onsuccess = () => res(req.result)
  })
  const store = db.transaction('entries').objectStore('entries')
  const all = await new Promise((res) => {
    const r = store.getAll()
    r.onsuccess = () => res(r.result)
  })
  const month = new Date().toLocaleDateString('sv').slice(0, 7)
  return all.filter((e) => e.kind === 'expense' && e.date.startsWith(month)).reduce((s, e) => s + e.amountCents, 0)
})
check('в базе есть расходы за месяц', totals > 0, String(totals))
await page.getByRole('button', { name: 'Год', exact: true }).click().catch(async () => {
  await page.getByText('Год', { exact: true }).click()
})
await page.waitForTimeout(600)
check('переключение периода не ломает экран', (await page.locator('main').innerText()).length > 30)

// ─── E. Настройки: тема и бэкап ──────────────────────────────────────────
await go('/settings')
await page.waitForTimeout(400)
check(
  'настройки открываются сверху, без автоскролла',
  (await page.evaluate(() => window.scrollY)) < 20,
)
const settingsOrder = await page.evaluate(() =>
  [...document.querySelectorAll('main h2')]
    .map((heading) => heading.textContent.trim())
    .filter((title) => title !== 'Диагностика'),
)
check(
  'разделы настроек идут по задачам',
  settingsOrder.join('|') === 'Основное|Покупки и чеки|Данные и память|Обновления|Опасная зона',
  settingsOrder.join(' | '),
)
check(
  'в справочниках видны счётчики',
  /Всего: \d+/.test(await page.locator('main').innerText()),
)
const paletteGroup = page.getByRole('radiogroup', { name: /Цветовая палитра/ })
check('палитры показаны в один ряд', (await paletteGroup.count()) === 1)
check(
  'пять кружков-палитр',
  (await paletteGroup.getByRole('radio').count()) === 5,
  String(await paletteGroup.getByRole('radio').count()),
)
await page.getByRole('radio', { name: 'Палитра «Мята»' }).click()
await page.waitForTimeout(350)
check(
  'палитра применяется',
  (await page.evaluate(() => document.documentElement.dataset.palette)) === 'mint',
)
await page.getByRole('radio', { name: 'Палитра «Бумага»' }).click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: 'Тёмная' }).click()
await page.waitForTimeout(400)
check('тёмная тема применяется', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark')

// Экспорт → импорт
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  page.getByRole('button', { name: /Экспорт в файл/ }).click(),
])
const path = await download.path()
check('бэкап скачивается файлом', Boolean(path), download.suggestedFilename())
await page.waitForTimeout(400)
check(
  'после экспорта виден статус последней копии',
  /Последняя копия:/.test(await page.locator('main').innerText()),
)

const before = (await dbAll('entries')).length
// Импорт открывает тот же шит бэкапов, затем выберем файл из хранилища
await page.getByRole('button', { name: /Импорт из файла/ }).click()
await page.waitForTimeout(450)
check('импорт открывает папку бэкапов', (await page.getByRole('dialog').count()) === 1)
await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click()
await page.waitForTimeout(400)
await page.locator('input[type=file]').setInputFiles(path)
await page.waitForTimeout(900)
const afterPick = (await dbAll('entries')).length
check('выбор файла не заменяет данные сразу', afterPick === before, `${before} → ${afterPick}`)
const confirmImport = page.getByRole('button', { name: 'Заменить данные' })
check('показано подтверждение импорта', (await confirmImport.count()) === 1)
const importAlert = page.getByRole('alert').filter({ hasText: 'Заменить текущие данные?' })
const alertBox = await importAlert.boundingBox()
const viewport = page.viewportSize()
const alertCenter = alertBox ? alertBox.y + alertBox.height / 2 : null
check(
  'подтверждение импорта в центре экрана',
  Boolean(
    alertBox &&
      viewport &&
      alertCenter !== null &&
      Math.abs(alertCenter - viewport.height / 2) < 90,
  ),
  JSON.stringify(alertBox),
)
await confirmImport.click()
await page.waitForTimeout(1400)
const after = (await dbAll('entries')).length
check('импорт восстанавливает то же число записей', before === after, `${before} → ${after}`)

// Автосохранение (автоэкспорт) в папку бэкапов
// Сначала проверяем, что настройки с уже включённым автосохранением не прыгают
await page.evaluate(() => {
  localStorage.setItem(
    'pt.autoBackup',
    JSON.stringify({ enabled: true, period: 'week', lastRunAt: null }),
  )
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(700)
check(
  'с включённым автосохранением настройки тоже открываются сверху',
  (await page.evaluate(() => window.scrollY)) < 20,
)
await page.evaluate(() => {
  localStorage.setItem(
    'pt.autoBackup',
    JSON.stringify({ enabled: false, period: 'week', lastRunAt: null }),
  )
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(500)

const autoSwitch = page.getByRole('switch', { name: 'Автосохранение' })
check('есть переключатель автосохранения', (await autoSwitch.count()) === 1)
check(
  'по умолчанию автосохранение выключено',
  (await autoSwitch.getAttribute('aria-checked')) === 'false',
)
const switchGeometry = () =>
  page.evaluate(() => {
    const sw = document.querySelector('[role="switch"][aria-label="Автосохранение"]')
    const track = sw?.querySelector('span')
    const thumb = track?.querySelector('span')
    if (!track || !thumb) return null
    const t = track.getBoundingClientRect()
    const h = thumb.getBoundingClientRect()
    return { offset: Math.round(h.left - t.left), right: Math.round(h.right), trackRight: Math.round(t.right) }
  })
const offGeometry = await switchGeometry()
check(
  'бегунок выключенного переключателя слева',
  offGeometry?.offset === 2,
  JSON.stringify(offGeometry),
)
await autoSwitch.click()
await page.waitForTimeout(700)
check('автосохранение включается', (await autoSwitch.getAttribute('aria-checked')) === 'true')
const onGeometry = await switchGeometry()
check(
  'бегунок включённого переключателя внутри трека',
  Boolean(onGeometry && onGeometry.right < onGeometry.trackRight && onGeometry.offset === 22),
  JSON.stringify(onGeometry),
)
const periodGroup = page.getByRole('group', { name: 'Период автосохранения' })
check('появился выбор периода', (await periodGroup.count()) === 1)
const periodBox = await periodGroup.boundingBox()
const periodViewport = page.viewportSize()
check(
  'ряд периода в центре экрана',
  Boolean(
    periodBox &&
      periodViewport &&
      Math.abs(periodBox.y + periodBox.height / 2 - periodViewport.height / 2) < 90,
  ),
  JSON.stringify(periodBox),
)
const periodButtons = periodGroup.getByRole('button')
check(
  'три плашки периода',
  (await periodButtons.count()) === 3 &&
    (await periodGroup.innerText()).replace(/\s+/g, '|') === 'День|Неделя|Месяц',
  (await periodGroup.innerText()).replace(/\s+/g, ' '),
)
await periodGroup.getByRole('button', { name: 'День' }).click()
check(
  'период сохраняется',
  (await periodGroup.getByRole('button', { name: 'День' }).getAttribute('aria-pressed')) === 'true',
)
await autoSwitch.click()
await page.waitForTimeout(300)
check(
  'автосохранение выключается',
  (await autoSwitch.getAttribute('aria-checked')) === 'false',
)

// Список бэкапов: 3 последних в шите + полноэкранный список всех
await page.evaluate(() => {
  window.__mockBackups = Array.from({ length: 7 }, (_, index) => ({
    name: `backup-2026-12-${String(10 - index).padStart(2, '0')}-1200.json`,
    label: `${10 - index}.12.2026, 12:00`,
    size: 1024 * (7 - index),
  }))
})
await page.getByRole('button', { name: /Импорт из файла/ }).click()
await page.waitForTimeout(600)
const backupSheet = page.getByRole('dialog', { name: 'Бэкапы', exact: true })
check(
  'в шите не больше 3 бэкапов',
  (await backupSheet.getByRole('button', { name: 'Восстановить', exact: true }).count()) === 3,
)
const showAll = backupSheet.getByRole('button', { name: /Показать все \(7\)/ })
check('есть кнопка «Показать все»', (await showAll.count()) === 1)
await showAll.click()
await page.waitForTimeout(500)
const allBackups = page.getByRole('dialog', { name: 'Все бэкапы', exact: true })
check('полный список открылся', (await allBackups.count()) === 1)
check('в полном списке все 7 бэкапов', (await allBackups.locator('li').count()) === 7)
await allBackups.getByRole('button', { name: 'Выйти из списка бэкапов' }).click()
await page.waitForTimeout(500)
check(
  'выход вернул в шит',
  (await allBackups.count()) === 0 && (await backupSheet.count()) === 1,
)
await backupSheet.getByRole('button', { name: 'Закрыть', exact: true }).click()
await page.waitForTimeout(400)
await page.evaluate(() => {
  delete window.__mockBackups
})

// Битый файл не должен ничего сломать
const beforeBroken = (await dbAll('entries')).length
await page.locator('input[type=file]').setInputFiles({
  name: 'bad.json',
  mimeType: 'application/json',
  buffer: Buffer.from('{"hello":1}'),
})
await page.waitForTimeout(900)
const afterBroken = (await dbAll('entries')).length
check('битый бэкап отклонён, данные целы', afterBroken === beforeBroken, `${beforeBroken} → ${afterBroken}`)

// ─── F. Нижний ряд и «плюс» ──────────────────────────────────────────────
// Нужны данные, иначе страница короче экрана и скроллить нечего
await go('/settings')
await page.evaluate(async () => {
  await window.__seedDemo?.()
})
await page.waitForTimeout(1200)
await go('/')
await page.evaluate(() => window.scrollTo(0, 1200))
await page.waitForTimeout(600)

const navState = await page.evaluate(() => {
  const nav = document.querySelector('nav[aria-label]')
  if (!nav) return { visible: false, plusInside: false }
  const rect = nav.getBoundingClientRect()
  return {
    visible: rect.top < window.innerHeight - 40,
    plusInside: Boolean(nav.querySelector('[aria-label="Добавить покупку"], [aria-label="Закрыть форму"]')),
  }
})
check('нижний ряд не скрывается при скролле вниз', navState.visible)
check('«плюс» находится в нижнем ряду', navState.plusInside)

await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(400)

// ─── H. Регрессии найденных багов ─────────────────────────────────────────
// H1. Суммы дня не должны врать при фильтре
await go('/settings')
await page.evaluate(async () => {
  await window.__clearAll?.()
})
await page.waitForTimeout(900)
await go('/')
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
let ed = page.getByRole('dialog')
await ed.getByLabel('Сумма покупки').fill('1000')
await ed.getByRole('button', { name: /Продукты/ }).first().click()
await ed.getByPlaceholder('Молоко, обед, метро…').fill('Продуктовый')
await ed.getByRole('button', { name: /^Добавить/ }).click()
await page.waitForTimeout(700)

await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
ed = page.getByRole('dialog')
await ed.getByLabel('Сумма покупки').fill('5000')
await ed.getByRole('button', { name: /Одежда/ }).first().click()
await ed.getByPlaceholder('Молоко, обед, метро…').fill('Одежда-магазин')
await ed.getByRole('button', { name: /^Добавить/ }).click()
await page.waitForTimeout(700)

const allText = (await page.locator('main').innerText()).replace(/\u00a0/g, ' ')
check('без фильтра день показывает 6 000 ₽', allText.includes('−6 000'), allText.replace(/\s+/g, ' ').slice(0, 90))

await page
  .getByRole('group', { name: 'Фильтр по категориям' })
  .getByRole('button', { name: 'Продукты', exact: true })
  .click()
await page.waitForTimeout(600)
const filteredText = (await page.locator('main').innerText()).replace(/\u00a0/g, ' ')
check('при фильтре день и месяц показывают 1 000 ₽', filteredText.includes('−1 000'), filteredText.replace(/\s+/g, ' ').slice(0, 110))
check('при фильтре старая сумма дня не остаётся', !filteredText.includes('−6 000'))

// H2. Доход нельзя редактировать формой покупки
await page
  .getByRole('group', { name: 'Фильтр по категориям' })
  .getByRole('button', { name: 'Все', exact: true })
  .click()
await page.waitForTimeout(400)
await go('/money')
await page.getByRole('button', { name: /Добавить доход/ }).first().click()
await page.waitForTimeout(500)
ed = page.getByRole('dialog')
await ed.locator('input[inputmode="decimal"]').first().fill('1234')
await ed.getByRole('button', { name: /Сохранить|Начислить|Добавить/ }).first().click()
await page.waitForTimeout(800)
await go('/')
const incomeRow = page.locator('main ul li').filter({ hasText: '+1' }).first()
if ((await incomeRow.count()) > 0) {
  await incomeRow.locator('button').first().click()
  await page.waitForTimeout(500)
  check('доход не открывается как покупка', (await page.getByRole('dialog').count()) === 0)
} else {
  check('доход не открывается как покупка', false, 'строка дохода не найдена')
}

// H2b. Доход правится и удаляется в «Деньгах», а не формой покупки
await go('/money')
await page.waitForTimeout(500)
const editIncome = page.getByRole('button', { name: /Изменить доход/ }).first()
check('строка дохода — кнопка правки', (await editIncome.count()) > 0)
if ((await editIncome.count()) > 0) {
  await editIncome.click()
  await page.waitForTimeout(500)
  const incomeSheet = page.getByRole('dialog')
  check('шит правки дохода открылся', /Новый доход|Доход/.test(await incomeSheet.innerText()))
  await incomeSheet.locator('input[inputmode="decimal"]').first().fill('4321')
  await incomeSheet.getByRole('button', { name: 'Сохранить доход' }).click()
  await page.waitForTimeout(800)
  const edited = (await dbAll('entries')).filter((e) => e.kind === 'income' && e.amountCents === 432100)
  check('сумма дохода обновилась', edited.length === 1, String(edited.length))

  await go('/money')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /Изменить доход/ }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить доход' }).click()
  await page.waitForTimeout(800)
  const left = (await dbAll('entries')).filter((e) => e.kind === 'income' && e.amountCents === 432100)
  check('доход удаляется', left.length === 0, String(left.length))
}

// H3. Будущая дата не сохраняется
await page.getByRole('button', { name: 'Добавить покупку' }).click()
await page.waitForTimeout(400)
ed = page.getByRole('dialog')
await ed.getByLabel('Сумма покупки').fill('99')
const tomorrow = await page.evaluate(() => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toLocaleDateString('sv')
})
await ed.locator('input[type=date]').fill(tomorrow)
await ed.getByRole('button', { name: /^Добавить/ }).click()
await page.waitForTimeout(800)
const todayIso = await page.evaluate(() => new Date().toLocaleDateString('sv'))
const futureSaved = (await dbAll('entries')).filter((e) => e.date === tomorrow)
check('покупка с будущей датой не сохраняется в будущем', futureSaved.length === 0, `date=${todayIso}`)

// H4. Несуществующая группа — понятное сообщение, а не вечная загрузка
await go('/group?id=no-such-group')
await page.waitForTimeout(1200)
const groupText = await page.locator('main').innerText()
check('несуществующая группа объясняется', /Такой группы нет/.test(groupText), groupText.replace(/\s+/g, ' ').slice(0, 60))

// H5. Бэкап без категорий не оставляет базу без категорий
await go('/settings')
const brokenBackup = await page.evaluate(() => JSON.stringify({
  app: 'purchase-tracker',
  version: 1,
  exportedAt: new Date().toISOString(),
  tables: { entries: [], categories: [], groups: [], pots: [], loans: [], receipts: [], receiptItems: [] },
}))
await page.locator('input[type=file]').setInputFiles({
  name: 'no-categories.json',
  mimeType: 'application/json',
  buffer: Buffer.from(brokenBackup),
})
await page.waitForTimeout(600)
const emptyConfirm = page.getByRole('button', { name: 'Заменить данные' })
if (await emptyConfirm.count()) await emptyConfirm.click()
await page.waitForTimeout(1400)
const cats = await dbAll('categories')
check('после пустого бэкапа категории на месте', cats.length >= 18, String(cats.length))

// ─── I. Клавиатура и состояния на экране настроек ────────────────────────
await go('/settings')
await page.evaluate(() => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  window.scrollTo(0, 0)
})

const focusStops = []
for (let index = 0; index < 30; index += 1) {
  await page.keyboard.press('Tab')
  const info = await page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body || !(el instanceof HTMLElement)) return null
    const style = getComputedStyle(el)
    return {
      label: (el.getAttribute('aria-label') || el.textContent || el.tagName)
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 32),
      ring: parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== 'none',
    }
  })
  if (info) focusStops.push(info)
}

check(
  'Tab обходит настройки — не меньше 8 остановок',
  focusStops.length >= 8,
  `остановок: ${focusStops.length}`,
)
check(
  'Tab доходит до валюты',
  focusStops.some((stop) => stop.label.includes('Доллар (USD)')),
  focusStops.slice(0, 5).map((stop) => stop.label).join(' | '),
)
check(
  'Tab доходит до оформления',
  focusStops.some((stop) => stop.label.includes('Системная')),
  focusStops.slice(-4).map((stop) => stop.label).join(' | '),
)
const withoutRing = focusStops.filter((stop) => !stop.ring)
check(
  'у клавиатурного фокуса видно кольцо',
  withoutRing.length === 0,
  withoutRing.slice(0, 2).map((stop) => stop.label).join(' | '),
)

// Нажатая плашка валюты: aria-pressed, другой фон и активация с клавиатуры
const usdButton = page.getByRole('button', { name: 'Доллар (USD)', exact: true })
const rubButton = page.getByRole('button', { name: 'Рубль (RUB)', exact: true })
await usdButton.focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(320)
const usdState = await usdButton.evaluate((el) => ({
  pressed: el.getAttribute('aria-pressed') === 'true',
  background: getComputedStyle(el).backgroundColor,
}))
const rubState = await rubButton.evaluate((el) => ({
  pressed: el.getAttribute('aria-pressed') === 'true',
  background: getComputedStyle(el).backgroundColor,
}))
check(
  'Enter на кнопке валюты переключает валюту',
  usdState.pressed &&
    !rubState.pressed &&
    (await page.evaluate(() => localStorage.getItem('pt.currency'))) === 'USD',
  `${usdState.background} / ${rubState.background}`,
)
check('нажатая плашка отличается фоном', usdState.background !== rubState.background)

await rubButton.focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(260)
check(
  'валюта вернулась на рубль',
  (await page.evaluate(() => localStorage.getItem('pt.currency'))) === 'RUB',
)

// ─── J. Сброс данных: предупреждение и таймер на 5 секунд ────────────────
// Кладём одну запись, чтобы сброс было на чём проверить
await page.evaluate(async () => {
  const db = await new Promise((resolve) => {
    const req = indexedDB.open('purchase-tracker')
    req.onsuccess = () => resolve(req.result)
  })
  await new Promise((resolve) => {
    const tx = db.transaction('entries', 'readwrite')
    tx.objectStore('entries').put({
      id: 'entry-before-reset',
      kind: 'expense',
      amountCents: 12345,
      date: new Date().toLocaleDateString('sv'),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      title: 'До сброса',
      source: 'manual',
    })
    tx.oncomplete = () => resolve(null)
    tx.onerror = () => resolve(null)
  })
  db.close()
})
await go('/settings')
const entriesBeforeReset = (await dbAll('entries')).length
await page.getByRole('button', { name: 'Сбросить данные', exact: true }).click()
await page.waitForTimeout(300)

const warningText = await page.locator('main').innerText()
check('предупреждение о сбросе показано', /Удалить все данные\?/.test(warningText))
const countdown = page.getByRole('button', { name: /Сбросить через \d+ с/ })
check('кнопка сброса ждёт таймер', (await countdown.count()) === 1)
check('до конца таймера кнопка неактивна', await countdown.isDisabled(), await countdown.innerText())

await page.waitForTimeout(5300)
const armedReset = page.getByRole('button', { name: 'Сбросить данные', exact: true })
check(
  'через 5 секунд кнопка активна',
  (await armedReset.count()) === 1 && !(await armedReset.isDisabled()),
)
await armedReset.click()
await page.waitForTimeout(1500)

const entriesAfterReset = await dbAll('entries')
const categoriesAfterReset = await dbAll('categories')
check(
  'сброс удалил записи',
  entriesAfterReset.length === 0,
  `${entriesBeforeReset} → ${entriesAfterReset.length}`,
)
check('категории вернулись к стандартным', categoriesAfterReset.length >= 18, String(categoriesAfterReset.length))

// ─── G. Узкий экран 320px ────────────────────────────────────────────────
const narrow = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
const np = await narrow.newPage()
await np.goto(`${base}/#/`, { waitUntil: 'networkidle' })
await np.waitForTimeout(700)
const overflow = await np.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
check('на 320px нет горизонтального переполнения', overflow <= 1, `${overflow}px`)
await narrow.close()

check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 3).join(' | '))

await browser.close()
console.log(`\n${failures === 0 ? 'Аудит пройден' : `Провалено: ${failures}`}`)
process.exitCode = failures === 0 ? 0 : 1
