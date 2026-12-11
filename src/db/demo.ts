import { db } from '@/db/db'
import { newId } from '@/lib/ids'
import { addDays, fromISODate, todayISO, type ISODate } from '@/lib/date'
import type { Entry, EntryKind, Group, Loan, Pot } from '@/db/types'

/**
 * Демо-данные для разработки и проверки интерфейса: два месяца реальной жизни
 * студента — продукты, кафе, транспорт, стипендия, копилка, долги и группа «Готовка еды».
 * Генератор детерминированный: скриншоты и тесты не «пляшут».
 */

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SHOPS = [
  { title: 'Пятёрочка', category: 'exp-food', items: ['Молоко 3,2%', 'Хлеб бородинский', 'Яйца С1'], min: 34000, max: 89000 },
  { title: 'Магнит', category: 'exp-food', items: ['Куриная грудка', 'Рис', 'Помидоры'], min: 42000, max: 120000 },
  { title: 'ВкусВилл', category: 'exp-food', items: ['Творог', 'Банан', 'Кофе в зёрнах'], min: 55000, max: 140000 },
  { title: 'Лента', category: 'exp-food', items: ['Макароны', 'Сыр', 'Сметана'], min: 60000, max: 210000 },
  { title: 'Шаурма на углу', category: 'exp-cafe', items: [], min: 25000, max: 45000 },
  { title: 'Кофейня «Хлеб»', category: 'exp-cafe', items: [], min: 18000, max: 42000 },
  { title: 'Столовая универа', category: 'exp-cafe', items: [], min: 12000, max: 26000 },
  { title: 'Метро', category: 'exp-transport', items: [], min: 5000, max: 7500 },
  { title: 'Автобус', category: 'exp-transport', items: [], min: 4000, max: 6500 },
  { title: 'Аптека', category: 'exp-health', items: [], min: 15000, max: 70000 },
  { title: 'Кино «Октябрь»', category: 'exp-fun', items: [], min: 60000, max: 140000 },
  { title: 'Spotify', category: 'exp-subs', items: [], min: 29900, max: 29900 },
  { title: 'Ozon', category: 'exp-household', items: [], min: 45000, max: 180000 },
  { title: 'Читай-город', category: 'exp-study', items: [], min: 70000, max: 210000 },
  { title: 'Подарок маме', category: 'exp-gifts', items: [], min: 90000, max: 260000 },
  { title: 'Wildberries', category: 'exp-clothes', items: [], min: 100000, max: 320000 },
  { title: 'МТС', category: 'exp-phone', items: [], min: 35000, max: 35000 },
]

function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)]!
}

function between(rand: () => number, min: number, max: number): number {
  return Math.round((min + rand() * (max - min)) / 100) * 100
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.entries, db.groups, db.pots, db.loans, db.receipts, db.receiptItems, db.productAliases, db.photos, db.thumbnails, db.familyMembers, db.familyShares],
    async () => {
      await Promise.all([
        db.entries.clear(),
        db.groups.clear(),
        db.pots.clear(),
        db.loans.clear(),
        db.receipts.clear(),
        db.receiptItems.clear(),
        db.productAliases.clear(),
        db.photos.clear(),
        db.thumbnails.clear(),
        db.familyMembers.clear(),
        db.familyShares.clear(),
      ])
    },
  )
}

export async function seedDemoData(): Promise<void> {
  await clearAllData()

  const rand = mulberry32(20261206)
  const today = todayISO()
  const entries: Entry[] = []

  const push = (
    kind: EntryKind,
    amountCents: number,
    date: ISODate,
    extra: Partial<Entry> = {},
  ) => {
    const created = Math.min(
      Date.parse(`${date}T12:00:00`) + Math.floor(rand() * 8 * 3600_000),
      Date.now() - 60_000,
    )
    entries.push({
      id: newId(),
      kind,
      amountCents,
      date,
      createdAt: created,
      updatedAt: created,
      source: 'manual',
      ...extra,
    })
  }

  // ─── Покупки за 62 дня ────────────────────────────────────────────────
  for (let back = 61; back >= 0; back--) {
    const date = addDays(today, -back)
    const dayOfWeek = fromISODate(date).getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6

    const purchasesToday = isWeekend ? 2 + Math.floor(rand() * 3) : 1 + Math.floor(rand() * 3)
    for (let i = 0; i < purchasesToday; i++) {
      const shop = pick(rand, SHOPS)
      const amount = between(rand, shop.min, shop.max)
      const note = shop.items.length ? shop.items.slice(0, 2 + Math.floor(rand() * 2)).join(', ') : undefined
      push('expense', amount, date, {
        categoryId: shop.category,
        title: shop.title,
        ...(note ? { note } : {}),
      })
    }
  }

  // ─── Доходы: стипендия 25-го, переводы от родителей дважды в месяц ────
  for (let back = 61; back >= 0; back--) {
    const date = addDays(today, -back)
    const day = Number(date.slice(8, 10))
    if (day === 25) {
      push('income', 8_000_00, date, { categoryId: 'inc-scholarship', title: 'Стипендия', source: 'recurring' })
    }
    if (day === 10 || day === 24) {
      push('income', 5_000_00, date, { categoryId: 'inc-parents', title: 'Перевод от мамы' })
    }
    if (day === 18) {
      push('income', 12_000_00, date, { categoryId: 'inc-job', title: 'Подработка: вёрстка' })
    }
  }

  // ─── Копилка ──────────────────────────────────────────────────────────
  const pot: Pot = {
    id: 'demo-pot-laptop',
    title: 'На ноутбук',
    icon: 'laptop',
    color: '#3a6fa4',
    targetCents: 60_000_00,
    sort: 10,
    archived: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  push('save_in', 8_000_00, addDays(today, -50), { potId: pot.id, note: 'Отложил со стипендии' })
  push('save_in', 6_000_00, addDays(today, -32), { potId: pot.id })
  push('save_in', 5_000_00, addDays(today, -18), { potId: pot.id })
  push('save_out', 2_000_00, addDays(today, -9), { potId: pot.id, note: 'Забрал на день рождения' })

  // ─── Долги ────────────────────────────────────────────────────────────
  const loanGiven: Loan = {
    id: 'demo-loan-kirill',
    person: 'Кирилл',
    direction: 'given',
    principalCents: 5_000_00,
    date: addDays(today, -21),
    dueDate: addDays(today, 9),
    note: 'На билеты в другой город',
    status: 'open',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  push('loan_out', 5_000_00, loanGiven.date, { loanId: loanGiven.id, note: 'Дал в долг: Кирилл' })
  push('loan_out_back', 2_000_00, addDays(today, -6), { loanId: loanGiven.id, note: 'Кирилл вернул часть' })

  const loanTaken: Loan = {
    id: 'demo-loan-anya',
    person: 'Аня',
    direction: 'taken',
    principalCents: 1_500_00,
    date: addDays(today, -12),
    dueDate: addDays(today, -2),
    status: 'open',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  push('loan_in', 1_500_00, loanTaken.date, { loanId: loanTaken.id, note: 'Занял у: Аня' })

  // ─── Группа «Готовка еды» ─────────────────────────────────────────────
  const group: Group = {
    id: 'demo-group-cooking',
    title: 'Готовка еды',
    icon: 'cooking-pot',
    color: '#3f7d58',
    note: 'Продукты на три дня основных приёмов пищи',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  const cookingDates: ISODate[] = [addDays(today, -5), addDays(today, -4), addDays(today, -3)]
  let cooked = 0
  for (const e of entries) {
    if (cooked >= 5) break
    if (e.kind !== 'expense') continue
    if (e.categoryId !== 'exp-food') continue
    if (!cookingDates.includes(e.date)) continue
    e.groupId = group.id
    cooked++
  }

  await db.transaction('rw', [db.entries, db.pots, db.loans, db.groups], async () => {
    await db.entries.bulkAdd(entries)
    await db.pots.add(pot)
    await db.loans.bulkAdd([loanGiven, loanTaken])
    await db.groups.add(group)
  })
}

/** Сколько записей в базе — для подписи в настройках */
export function entryCount(): Promise<number> {
  return db.entries.count()
}
