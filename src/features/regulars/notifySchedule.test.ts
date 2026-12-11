import { describe, expect, it } from 'vitest'
import type { Regular } from '@/db/types'
import { nextNotificationDate } from '@/features/regulars/notifySchedule'

const regular = (overrides: Partial<Regular> = {}): Regular => ({
  id: 'r1',
  title: 'Квартплата',
  amountCents: 500_000,
  period: 'month',
  dayOfMonth: 10,
  active: 1,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
})

describe('следующее напоминание о регулярном платеже', () => {
  it('месячный: ближайшее число строго после сегодня', () => {
    expect(nextNotificationDate(regular({ dayOfMonth: 10 }), '2026-12-05')).toBe('2026-12-10')
    expect(nextNotificationDate(regular({ dayOfMonth: 10 }), '2026-12-10')).toBe('2027-01-10')
    expect(nextNotificationDate(regular({ dayOfMonth: 31 }), '2026-12-01')).toBe('2026-12-28')
  })

  it('недельный: ближайший день недели строго после сегодня', () => {
    // 10 декабря 2026 — четверг
    expect(nextNotificationDate(regular({ period: 'week', weekday: 1 }), '2026-12-10')).toBe(
      '2026-12-14',
    )
    expect(nextNotificationDate(regular({ period: 'week', weekday: 4 }), '2026-12-10')).toBe(
      '2026-12-17',
    )
  })

  it('неактивный платёж не напоминает', () => {
    expect(nextNotificationDate(regular({ active: 0 }), '2026-12-05')).toBeNull()
  })

  it('битая дата не ломает приложение', () => {
    expect(nextNotificationDate(regular(), 'не-дата')).toBeNull()
  })
})
