/**
 * Генератор импортируемого JSON из рукописной истории покупок.
 * Запуск: node scripts/make-history-import.mjs
 *
 * Кладёт файл в public/import/history-2026.json — его можно открыть с телефона
 * по адресу http://localhost:4173/import/history-2026.json и импортировать
 * через «Ещё → Импорт из файла».
 */
import fs from 'node:fs'
import path from 'node:path'

const RAW = `05.10.26 сыр 545
05.10.26
сыр 545р
Подушечки шоколадные 100р
06.10.26
Калькулятор 810р
Чай 200р
Хлеб 60р
07.10.26
Мама +4000р
Шаурма 297р
Молоко 53р
Нектарины 98р
08.10.26
Стипендия +2610р
Йота связь 500р
Метро 130р
Готовка еды 516р
Йогурт питьевой 120
Шарики шоколадные 230р
09.10.26
Сушки 50р
Дезодорант 379р
Гель для душа 140р
10.10.26
Молоко 20р
11.10.26
Цветные разделители для тетради 115р
Туалетная бумага 60р
Готовка еды 116р
Яблоки 34р
Хлеб 60р
13.10.26
Карманы для листов А4 508р
Шоколадные Подушечки 90р
Готовый завтрак колечки 95р
Готовка еды 509р
14.10.26
Шефроллы из ростикса 249р
Подарки на интерактив 60р
Молоко 90р
Семечки 41р
Мама +5000р
Комуналка 1514р
Комуналка Серёги 250р
16.10.26
Сахар 45р
Готовка еды 742р
Йогурт питьевой 120р
Яблоки 87р
17.10.26
Молоко 150р
18.10.26
Батон 50р
Носки 938р
Мочалка 654р
Проезд 260р
Рулет 30р
19.10.26
Готовка еды 513р
20.10.26
Печенье 97р
Шоколадные шарики 270р
21.10.26
Суп в столовой 120р
Ростикс 291р
Квас очаковский 45р
Куртка 4179р
Мама +9200р
Молоко 85р
23.10.26
Стипендия +3007р
Молоко 80р
Готовка еды 746р
24.10.26
Связь теле2 240р
Квас + закуски 270р
26.10.26
Сыр 579р
Молоко 80р
Сливы 52р
28.10.26
Ростикс 250р
Лимонад 80р
Кружка 203р
Молоко 100р
Шоколадные шарики 240р
Батон 48р
01.11.26
Чипсы 60р
Сухарики 70р
Квас 40р
Пакет 10р
Шоколадные шарики 435р
Наггетсы 74р
Колбаса 62р
Торт 25р
Молоко 148р
Готовка еды 24р
02.11.26
Йота связь 500р
Мама +6000р
Жилье оплата 2006р
03.11.26
Ростикс акция с брелком 459р
Печенье 258р
Яблоки 78р
Батон 50р
Туалетная бумага 60р
Кетчуп 110р
04.11.26
Готовка еды 610р
06.11.26
Стипендия +2610р
Квас 40р
Подарки Артёму 764р
Еда на др Артёма 427р
07.11.26
Батон 48р
Молоко 147р
08.11.26
Готовка еды 600р
Макароны 163р
10.11.26
Линейка 91р
Циркуль 314р
Йогурт 120р
Готовка еды 352р
11.11.26
Ии агент 309р
Кетчуп чили 160р
Молоко 147р
Гель для душа 140р
Колбаса 150р
14.11.26
Накопления 1000р
Сыр 266р
Оладушки 58р
Шторы 615р
Хлеб 49р
Пакеты для мусора 20р
16.11.26
Молоко 74р
Готовка еды 57р
Мама +10000р
Обувь 4146р
Сухие завтраки 520р
Ии подписка 210р
От тараканов средство 80р
19.11.26
Горчица 75р
Готовка еды 792р
Хлеб 99р
Сыр 596р
Апельсины 79р
Молоко 74р
Доски разделочные 287р
20.11.26
Печенье 159р
Оплата впн 569р (на 3 месяца)
Чипсы и снеки 256р
21.11.26
Колбаса 140р
Снеки 50р
Яблоки 77р
Лимонад 180р
22.11.26
Проезд 153р
Донорство крови +1200р
Накопления 1200р
24.11.26
Шаурма 297р
Связь 240р
Газировка 75р
Снеки 9р
25.11.26
Сельдь 240р
Картошка 17р
Стипендия +3783р
Накопления 2500р
26.11.26
Снеки 50р
Готовка еды 853р
Апельсин 85р
Батон 48р
27.11.26
Ии агент 130р
Термобелье 1519р
Духи 874р
28.11.26
Снеки и газировка 484р
Из накоплений +1358р
Сахар 85р
Метро 260р
Киви 40р
Готовка еды 524р
30.11.26
Из накоплений +266р
Шпатлевка для хобби 266р
Хлеб 48р
Сушки 50р
Молоко 140р
Печенье 99р
1.12.26
Папа +1000р
2.12.26
Связь интернет 250р
Продукты для буррито 127р
Готовка еды 280р
Оплата общежития 2137р
4.12.26
Батон 48р
Шоколадные шарики 270р`

/* ------------------------------- категории ------------------------------ */

const CATEGORIES = [
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 10 },
  { id: 'exp-cafe', name: 'Кафе и доставка', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 20 },
  { id: 'exp-transport', name: 'Транспорт', icon: 'bus', color: '#3a6fa4', kind: 'expense', sort: 30 },
  { id: 'exp-home', name: 'Жильё', icon: 'house', color: '#6b5a94', kind: 'expense', sort: 40 },
  { id: 'exp-health', name: 'Здоровье', icon: 'heart-pulse', color: '#a4483f', kind: 'expense', sort: 50 },
  { id: 'exp-study', name: 'Учёба', icon: 'book-open', color: '#4d6b8a', kind: 'expense', sort: 60 },
  { id: 'exp-clothes', name: 'Одежда', icon: 'shirt', color: '#8a5a7a', kind: 'expense', sort: 70 },
  { id: 'exp-phone', name: 'Связь и интернет', icon: 'smartphone', color: '#4a7a7d', kind: 'expense', sort: 80 },
  { id: 'exp-subs', name: 'Подписки', icon: 'clapperboard', color: '#7a6a3a', kind: 'expense', sort: 90 },
  { id: 'exp-fun', name: 'Развлечения', icon: 'gamepad-2', color: '#8a4a4a', kind: 'expense', sort: 100 },
  { id: 'exp-gifts', name: 'Подарки', icon: 'gift', color: '#9a5a3a', kind: 'expense', sort: 110 },
  { id: 'exp-other', name: 'Прочее', icon: 'sparkles', color: '#777f78', kind: 'expense', sort: 120 },
  { id: 'inc-scholarship', name: 'Стипендия', icon: 'graduation-cap', color: '#2f7d5a', kind: 'income', sort: 10 },
  { id: 'inc-parents', name: 'От родителей', icon: 'users', color: '#3a6fa4', kind: 'income', sort: 20 },
  { id: 'inc-job', name: 'Подработка', icon: 'briefcase', color: '#7a6a3a', kind: 'income', sort: 30 },
  { id: 'inc-other', name: 'Другой доход', icon: 'money', color: '#4a7a7d', kind: 'income', sort: 40 },
].map((c) => ({ ...c, archived: 0, system: true }))

/** Первое совпадение задаёт категорию */
const RULES = [
  [/(мама|папа)/i, 'inc-parents'],
  [/стипенди/i, 'inc-scholarship'],
  [/донорств/i, 'inc-other'],

  [/ростикс|шефролл|шаурм|столов|наггетс|бургер|пицц|суши/i, 'exp-cafe'],
  [/метро|проезд|автобус|такси/i, 'exp-transport'],
  [/комуналк|жилье|жильё|общежит|таракан|мусор|лампочк/i, 'exp-home'],
  [/йота|теле2|связь|интернет|мтс|билайн|мегафон/i, 'exp-phone'],
  [/впн|подписк|ии агент|ии \\b|нейросет/i, 'exp-subs'],
  [/калькулятор|разделител|карманы|линейк|циркул|тетрад|ручк|карандаш/i, 'exp-study'],
  [/куртк|носки|обув|термобель|футболк|джинс|кроссовк/i, 'exp-clothes'],
  [/подарк|др артём|интерактив/i, 'exp-gifts'],
  [/дезодорант|гель для душа|мочалк|духи|шампун|мыл|паст|щетк|щётк/i, 'exp-health'],
  [/штор|доски разделочн|кружк|шпатлевк|термос|полотенц|плед/i, 'exp-other'],
]

const FOOD =
  /сыр|молок|хлеб|батон|яблок|апельсин|слив|киви|нектарин|картош|сахар|макарон|колбас|сельд|кетчуп|сушк|печень|подушечк|шарик|чипс|сухарик|квас|лимонад|газировк|снек|торт|рулет|йогурт|завтрак|оладушк|пакет|горчиц|семечк|бурито|готовка ед|продукт|чай|наггетс/i

/* -------------------------------- парсинг ------------------------------- */

const entries = []
let currentDate = null
let seq = 0

const pad = (n) => String(n).padStart(2, '0')

for (const rawLine of RAW.split('\n')) {
  let line = rawLine.trim()
  if (!line) continue

  const dateMatch = line.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})\b/)
  if (dateMatch) {
    currentDate = `20${dateMatch[3]}-${pad(dateMatch[2])}-${pad(dateMatch[1])}`
    line = line.slice(dateMatch[0].length).trim()
    if (!line) continue
  }
  if (!currentDate) continue

  // дубль первой строки («05.10.26 сыр 545») — тот же сыр, что и в блоке ниже
  if (currentDate === '2026-10-05' && /^сыр\s+545$/.test(line)) continue

  // скобки — это пояснение, а не сумма: «569р (на 3 месяца)»
  line = line.replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim()
  if (!line) continue

  const numbers = [...line.matchAll(/(\d+)/g)]
  if (numbers.length === 0) continue
  const amountMatch = numbers[numbers.length - 1]
  const rubles = Number(amountMatch[1])
  if (!Number.isFinite(rubles) || rubles <= 0) continue

  const before = line.slice(0, amountMatch.index).trimEnd()
  const isIncome = before.endsWith('+')
  let name = before.replace(/\+$/, '').replace(/\(.*?\)/g, '').trim()
  name = name.replace(/[.,;]+$/, '').trim()
  if (!name) continue

  const lower = name.toLowerCase()
  const isSaveIn = /^накоплени/i.test(name)
  const isSaveOut = /^из накоплени/i.test(name)

  let kind = 'expense'
  let categoryId = 'exp-other'
  let potId

  if (isSaveOut) {
    kind = 'save_out'
    potId = 'pot-savings'
    name = 'Из копилки'
  } else if (isSaveIn) {
    kind = 'save_in'
    potId = 'pot-savings'
    name = 'В копилку'
  } else if (isIncome) {
    kind = 'income'
    categoryId = RULES.find(([re]) => re.test(lower))?.[1] ?? 'inc-other'
  } else {
    categoryId = RULES.find(([re]) => re.test(lower))?.[1] ?? (FOOD.test(lower) ? 'exp-food' : 'exp-other')
  }

  seq += 1
  const day = new Date(`${currentDate}T12:00:00`).getTime()
  entries.push({
    id: `imp-${String(seq).padStart(4, '0')}`,
    kind,
    amountCents: rubles * 100,
    date: currentDate,
    createdAt: day + seq * 1000,
    updatedAt: day + seq * 1000,
    source: 'import',
    title: name,
    ...(kind === 'expense' || kind === 'income' ? { categoryId } : {}),
    ...(potId ? { potId } : {}),
  })
}

const json = {
  app: 'purchase-tracker',
  version: 1,
  exportedAt: new Date().toISOString(),
  tables: {
    entries,
    categories: CATEGORIES,
    groups: [],
    pots: [
      {
        id: 'pot-savings',
        title: 'Накопления',
        icon: 'target',
        color: '#3f7d58',
        targetCents: 0,
        sort: 10,
        archived: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ],
    loans: [],
    receipts: [],
    receiptItems: [],
  },
}

// Файл кладём только в корень проекта: личная история не должна попадать в сборку
const file = 'history-2026.json'
fs.writeFileSync(file, JSON.stringify(json, null, 2), 'utf8')

/* ------------------------------- проверка ------------------------------- */

const sum = (kind) => entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amountCents, 0)
const dates = entries.map((e) => e.date).sort()
const byCategory = new Map()
for (const e of entries) {
  if (e.kind !== 'expense') continue
  byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0) + e.amountCents)
}

console.log(`записей: ${entries.length}`)
console.log(`период: ${dates[0]} … ${dates[dates.length - 1]}`)
console.log(`расходы: ${(sum('expense') / 100).toFixed(2)} ₽`)
console.log(`доходы: ${(sum('income') / 100).toFixed(2)} ₽`)
console.log(`в копилку: ${(sum('save_in') / 100).toFixed(2)} ₽, из копилки: ${(sum('save_out') / 100).toFixed(2)} ₽`)
console.log('по категориям:')
for (const [id, cents] of [...byCategory].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${CATEGORIES.find((c) => c.id === id)?.name ?? id}: ${(cents / 100).toFixed(2)} ₽`)
}
console.log(`файл: ${file}`)
