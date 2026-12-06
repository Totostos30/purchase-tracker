import { formatMoney } from '@/lib/money'

/**
 * Деньги на экране статистики. Всегда типографский минус U+2212 и «+» для дохода:
 * дефис из Intl.NumberFormat в интерфейсе не показываем.
 */
export function signedMoney(cents: number, mode: 'auto' | 'minus' | 'plus' = 'auto'): string {
  const abs = Math.abs(cents)
  if (mode === 'minus') return `−${formatMoney(abs)}`
  if (mode === 'plus') return `+${formatMoney(abs)}`
  if (cents < 0) return `−${formatMoney(abs)}`
  if (cents > 0) return `+${formatMoney(abs)}`
  return formatMoney(0)
}

/**
 * Сумма без знака для KPI, легенды и карточек.
 * От миллиона рублей сжимаем до «1,2 млн ₽», чтобы число не вылезало из ячейки на 360px.
 */
export function money(cents: number): string {
  const abs = Math.abs(cents)
  if (abs >= 100_000_000) return formatMoney(abs, { compact: true })
  return formatMoney(abs)
}

/** Количество товара из чека: 2 становится «2 шт.», 1,5 — «1,5 шт.» */
export function quantity(qty: number): string {
  const rounded = Math.round(qty * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
  return `${text} шт.`
}
