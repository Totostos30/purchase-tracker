/* Регулярные расходы: подписки, проездной, квартплата. */

import { db } from '@/db/db'
import { addDays, startOfMonth, todayISO } from '@/lib/date'
import type { Entry, Regular } from '@/db/types'

export interface RegularDraft {
  title: string
  amountCents: number
  categoryId?: string
  period: 'week' | 'month'
  dayOfMonth: number
  weekday: number
}

export function emptyRegular(): RegularDraft {
  return { title: '', amountCents: 0, period: 'month', dayOfMonth: 1, weekday: 1 }
}

/** 'YYYY-MM-DD' → Date без часового пояса */
function parseISO(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1)
}

function toISO(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Когда регулярный расход должен был списаться в последний раз.
 * Месячные — по дню месяца (1–28), недельные — по дню недели.
 */
export function dueDate(regular: Regular, today = todayISO()): string | null {
  const current = parseISO(today)

  if (regular.period === 'week') {
    const target = regular.weekday ?? 1
    const shift = (current.getDay() - target + 7) % 7
    const candidate = addDays(today, -shift)
    return candidate <= today ? candidate : null
  }

  const day = Math.min(28, Math.max(1, regular.dayOfMonth ?? 1))
  const candidate = toISO(new Date(current.getFullYear(), current.getMonth(), day))
  if (candidate <= today) return candidate

  // в этом месяце день ещё не наступил — берём прошлый месяц
  const previous = new Date(current.getFullYear(), current.getMonth() - 1, day)
  return toISO(previous)
}

export function isDue(regular: Regular, today = todayISO()): boolean {
  if (!regular.active) return false
  const due = dueDate(regular, today)
  if (!due) return false
  if (!regular.lastChargedISO) return due <= today
  return due > regular.lastChargedISO
}

export function listRegulars(): Promise<Regular[]> {
  return db.regulars.orderBy('createdAt').toArray()
}

export async function saveRegular(id: string | null, draft: RegularDraft): Promise<string> {
  const now = Date.now()
  const id2 = id ?? `reg-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const existing = id ? await db.regulars.get(id) : undefined

  const regular: Regular = {
    id: id2,
    title: draft.title.trim() || 'Регулярный расход',
    amountCents: Math.max(1, Math.round(draft.amountCents)),
    ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
    period: draft.period,
    ...(draft.period === 'month' ? { dayOfMonth: Math.min(28, Math.max(1, draft.dayOfMonth)) } : {}),
    ...(draft.period === 'week' ? { weekday: Math.min(6, Math.max(0, draft.weekday)) } : {}),
    active: existing?.active ?? 1,
    ...(existing?.lastChargedISO ? { lastChargedISO: existing.lastChargedISO } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }

  await db.regulars.put(regular)
  return id2
}

export async function toggleRegular(id: string): Promise<void> {
  const regular = await db.regulars.get(id)
  if (!regular) return
  await db.regulars.update(id, { active: regular.active ? 0 : 1, updatedAt: Date.now() })
}

export async function removeRegular(id: string): Promise<void> {
  await db.regulars.delete(id)
}

export interface PostedRegular {
  id: string
  title: string
  amountCents: number
  entryId: string
}

/**
 * Проводит все просроченные регулярные расходы.
 * Идемпотентно: у каждой записи хранится дата последнего списания,
 * поэтому повторный запуск в тот же день ничего не создаст.
 */
export async function postDueRegulars(today = todayISO()): Promise<PostedRegular[]> {
  const regulars = await db.regulars.toArray()
  const due = regulars.filter((regular) => isDue(regular, today))
  if (due.length === 0) return []

  const posted: PostedRegular[] = []
  await db.transaction('rw', [db.entries, db.regulars], async () => {
    for (const regular of due) {
      const date = dueDate(regular, today) ?? today
      const entry: Entry = {
        id: `e-reg-${regular.id}-${date}`,
        kind: 'expense',
        amountCents: regular.amountCents,
        date,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        ...(regular.categoryId ? { categoryId: regular.categoryId } : {}),
        title: regular.title,
        source: 'recurring',
      }
      await db.entries.put(entry)
      await db.regulars.update(regular.id, { lastChargedISO: date, updatedAt: Date.now() })
      posted.push({ id: regular.id, title: regular.title, amountCents: regular.amountCents, entryId: entry.id })
    }
  })

  return posted
}

/** «5-го числа каждого месяца» / «каждый понедельник» */
export function describeSchedule(regular: Regular): string {
  if (regular.period === 'week') {
    const days = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу']
    return `каждый ${days[regular.weekday ?? 1] ?? 'понедельник'}`
  }
  return `${regular.dayOfMonth ?? 1}-го числа`
}

export { startOfMonth }
