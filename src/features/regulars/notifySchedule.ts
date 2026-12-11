import type { Regular } from '@/db/types'

/** Во сколько напоминать: 10:00 по местному времени в день платежа */
export const NOTIFICATION_HOUR = 10

function toISO(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Следующая дата напоминания — строго после сегодняшнего дня: сегодняшний
 * платёж уже обрабатывается при запуске, поэтому напоминаем о следующем.
 */
export function nextNotificationDate(regular: Regular, fromISO: string): string | null {
  if (!regular.active) return null
  const [year, month, day] = fromISO.split('-').map(Number)
  if (!year || !month || !day) return null
  const from = new Date(year, month - 1, day)

  if (regular.period === 'month') {
    const targetDay = Math.min(28, Math.max(1, regular.dayOfMonth ?? 1))
    const candidate = new Date(year, month - 1, targetDay)
    if (candidate <= from) candidate.setMonth(candidate.getMonth() + 1)
    return toISO(candidate)
  }

  const targetWeekday = Math.min(6, Math.max(0, regular.weekday ?? 1))
  const candidate = new Date(year, month - 1, day)
  candidate.setDate(candidate.getDate() + ((targetWeekday - candidate.getDay() + 7) % 7))
  if (candidate <= from) candidate.setDate(candidate.getDate() + 7)
  return toISO(candidate)
}
