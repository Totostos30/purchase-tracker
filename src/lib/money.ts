/**
 * Деньги храним в копейках (целые числа), чтобы 0.1 + 0.2 не превращалось в 0.30000000000000004.
 * Форматирование — только на границе отображения.
 */

import { currencySymbol } from '@/lib/currency'

const ruNumber = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

/** Целые рубли — без копеек, остальные — всегда два знака: 45,50 а не 45,5 */
const ruWhole = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const ruKopecks = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** 123456 → "1 234,56 ₽" */
export function formatMoney(cents: number, opts: { sign?: boolean; compact?: boolean } = {}): string {
  const value = cents / 100
  const abs = Math.abs(cents)
  const body = opts.compact && abs >= 100_000_00 ? compactRuble(value) : formatAmount(cents)
  const sign = opts.sign && cents > 0 ? '+' : ''
  return `${sign}${body}\u00a0${currencySymbol()}`
}

function compactRuble(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${ruNumber.format(Math.round(value / 1_000_00) / 10)}\u00a0млн`
  return `${ruNumber.format(Math.round(value / 1000))}\u00a0тыс.`
}

/** 123456 → "1 234,56" без знака валюты (для таблиц и графиков) */
export function formatAmount(cents: number): string {
  return cents % 100 === 0 ? ruWhole.format(cents / 100) : ruKopecks.format(cents / 100)
}

/**
 * Парсер ввода суммы человеком: "1 234,5", "1234.50", "1 234", "2к" → копейки.
 * Возвращает null, если непонятно.
 */
export function parseMoneyInput(input: string): number | null {
  let s = input.trim().toLowerCase().replace(/\s|\u00a0/g, '')
  if (!s) return null

  let multiplier = 1
  if (s.endsWith('к') || s.endsWith('k')) {
    multiplier = 1000
    s = s.slice(0, -1)
  } else if (s.endsWith('м') || s.endsWith('m')) {
    multiplier = 1_000_000
    s = s.slice(0, -1)
  }

  s = s.replace(',', '.')
  if (!/^\d*\.?\d{0,2}$/.test(s)) return null

  const value = Number.parseFloat(s)
  if (!Number.isFinite(value)) return null
  return Math.round(value * multiplier * 100)
}
