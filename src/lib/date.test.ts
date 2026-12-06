import { describe, expect, it } from 'vitest'
import { addDays, dayHeading, dayMonth, daysBetween, monthLabel, weekdayName } from '@/lib/date'

describe('date helpers', () => {
  it('addDays переходит через границу месяца и года', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-12-15', 0)).toBe('2026-12-15')
  })

  it('daysBetween считает разницу в днях', () => {
    expect(daysBetween('2026-12-01', '2026-12-10')).toBe(9)
    expect(daysBetween('2026-12-10', '2026-12-01')).toBe(-9)
    expect(daysBetween('2026-12-01', '2026-12-01')).toBe(0)
  })

  it('день недели и дата по-русски', () => {
    expect(weekdayName('2026-12-04')).toBe('пятница')
    expect(weekdayName('2026-12-04', true)).toBe('пт')
    expect(dayMonth('2026-12-04')).toBe('4 декабря')
    expect(monthLabel('2026-12-04')).toBe('декабрь 2026')
  })

  it('заголовок дня: сегодня/вчера/дата', () => {
    expect(dayHeading('2026-12-04', '2026-12-04')).toBe('Сегодня')
    expect(dayHeading('2026-12-03', '2026-12-04')).toBe('Вчера')
    expect(dayHeading('2026-11-30', '2026-12-04')).toBe('понедельник, 30 ноября')
  })
})
