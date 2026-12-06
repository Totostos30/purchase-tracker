import { describe, expect, it } from 'vitest'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'

describe('formatMoney', () => {
  it('форматирует рубли с неразрывным пробелом', () => {
    expect(formatMoney(123456)).toBe('1\u00a0234,56\u00a0₽')
  })

  it('целые рубли без копеек', () => {
    expect(formatMoney(50000)).toBe('500\u00a0₽')
  })

  it('знак плюс только по запросу и только для положительных', () => {
    expect(formatMoney(100, { sign: true })).toBe('+1\u00a0₽')
    expect(formatMoney(-100, { sign: true })).toBe('-1\u00a0₽')
  })

  it('компактный вид для больших сумм', () => {
    expect(formatMoney(1_200_000_00, { compact: true })).toContain('млн')
    expect(formatMoney(120_000_00, { compact: true })).toContain('тыс.')
    expect(formatMoney(12_500_00, { compact: true })).toBe('12\u00a0500\u00a0₽')
  })

  it('formatAmount без валюты', () => {
    expect(formatAmount(123456)).toBe('1\u00a0234,56')
  })
})

describe('parseMoneyInput', () => {
  it('простые числа', () => {
    expect(parseMoneyInput('450')).toBe(45000)
    expect(parseMoneyInput('1 234,50')).toBe(123450)
    expect(parseMoneyInput('1234.5')).toBe(123450)
    expect(parseMoneyInput('0,99')).toBe(99)
  })

  it('суффиксы тысяч и миллионов', () => {
    expect(parseMoneyInput('2к')).toBe(200000)
    expect(parseMoneyInput('1,5k')).toBe(150000)
    expect(parseMoneyInput('1м')).toBe(100000000)
  })

  it('мусор возвращает null', () => {
    expect(parseMoneyInput('')).toBeNull()
    expect(parseMoneyInput('abc')).toBeNull()
    expect(parseMoneyInput('12,345')).toBeNull()
    expect(parseMoneyInput('1.2.3')).toBeNull()
  })

  it('не теряет копейки на плавающей точке', () => {
    expect(parseMoneyInput('0,07')).toBe(7)
    expect(parseMoneyInput('19,99')).toBe(1999)
  })
})
