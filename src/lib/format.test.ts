import { describe, expect, it } from 'vitest'
import { monthLabel } from '@/lib/date'
import { countLabel, plural } from '@/lib/plural'

describe('monthLabel', () => {
  it('пишет месяц в именительном падеже для всех 12 месяцев', () => {
    const expected = [
      'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
      'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
    ]
    expected.forEach((name, i) => {
      const month = String(i + 1).padStart(2, '0')
      expect(monthLabel(`2026-${month}-15`)).toBe(`${name} 2026`)
    })
  })

  it('не портит «март», «май», «август» (регрессия подмены букв)', () => {
    expect(monthLabel('2026-03-01')).toBe('март 2026')
    expect(monthLabel('2026-05-01')).toBe('май 2026')
    expect(monthLabel('2026-08-01')).toBe('август 2026')
  })
})

describe('plural', () => {
  it('склоняет по-русски', () => {
    const cases: [number, string][] = [
      [1, 'покупка'],
      [2, 'покупки'],
      [4, 'покупки'],
      [5, 'покупок'],
      [11, 'покупок'],
      [21, 'покупка'],
      [22, 'покупки'],
      [101, 'покупка'],
      [111, 'покупок'],
    ]
    for (const [n, word] of cases) {
      expect(plural(n, 'покупка', 'покупки', 'покупок')).toBe(word)
    }
  })

  it('countLabel склеивает число и слово', () => {
    expect(countLabel(1, 'группа', 'группы', 'групп')).toBe('1 группа')
    expect(countLabel(5, 'группа', 'группы', 'групп')).toBe('5 групп')
  })
})
