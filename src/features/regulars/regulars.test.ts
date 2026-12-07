import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '@/db/db'
import {
  describeSchedule,
  dueDate,
  isDue,
  postDueRegulars,
  removeRegular,
  saveRegular,
  toggleRegular,
} from '@/features/regulars/regulars'
import type { Regular } from '@/db/types'

function regular(overrides: Partial<Regular> = {}): Regular {
  return {
    id: 'r1',
    title: 'Подписка',
    amountCents: 29_900,
    period: 'month',
    dayOfMonth: 5,
    active: 1,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

describe('регулярные расходы', () => {
  beforeEach(async () => {
    await db.regulars.clear()
    await db.entries.clear()
  })

  it('месячный расход списывается по дню месяца', () => {
    const item = regular({ dayOfMonth: 5 })
    expect(dueDate(item, '2026-12-10')).toBe('2026-12-05')
    // день ещё не наступил — берём прошлый месяц
    expect(dueDate(item, '2026-12-03')).toBe('2026-11-05')
  })

  it('недельный расход списывается по дню недели', () => {
    // 2026-12-07 — понедельник
    const monday = regular({ period: 'week', weekday: 1 })
    expect(dueDate(monday, '2026-12-07')).toBe('2026-12-07')
    expect(dueDate(monday, '2026-12-09')).toBe('2026-12-07')
  })

  it('просрочка видна только один раз', () => {
    const item = regular({ dayOfMonth: 5 })
    expect(isDue(item, '2026-12-10')).toBe(true)
    expect(isDue({ ...item, lastChargedISO: '2026-12-05' }, '2026-12-10')).toBe(false)
  })

  it('выключенный расход не считается просроченным', () => {
    expect(isDue(regular({ active: 0 }), '2026-12-10')).toBe(false)
  })

  it('проведение создаёт запись и повторно ничего не делает', async () => {
    await saveRegular(null, {
      title: 'Музыка',
      amountCents: 29_900,
      period: 'month',
      dayOfMonth: 5,
      weekday: 1,
    })

    const first = await postDueRegulars('2026-12-10')
    expect(first).toHaveLength(1)
    expect(await db.entries.count()).toBe(1)

    const second = await postDueRegulars('2026-12-10')
    expect(second).toHaveLength(0)
    expect(await db.entries.count()).toBe(1)

    const entry = (await db.entries.toArray())[0]
    expect(entry?.source).toBe('recurring')
    expect(entry?.amountCents).toBe(29_900)
    expect(entry?.date).toBe('2026-12-05')
  })

  it('выключение и удаление работают', async () => {
    const id = await saveRegular(null, {
      title: 'Проездной',
      amountCents: 2_000_00,
      period: 'month',
      dayOfMonth: 1,
      weekday: 1,
    })

    await toggleRegular(id)
    expect((await db.regulars.get(id))?.active).toBe(0)

    await removeRegular(id)
    expect(await db.regulars.count()).toBe(0)
  })

  it('описание расписания понятное', () => {
    expect(describeSchedule(regular({ dayOfMonth: 5 }))).toBe('5-го числа')
    expect(describeSchedule(regular({ period: 'week', weekday: 1 }))).toBe('каждый понедельник')
  })
})
