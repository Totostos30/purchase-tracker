/**
 * Покупка из чека: одна запись на каждую позицию, с делением на 1–4 части.
 *
 * Итог чека — только для сверки: сумма позиций должна с ним сходиться.
 * Сама запись в тратах — это доля человека: 33,89 при делении на 2 → 16,95.
 */

export interface DraftItem {
  name: string
  qty: number
  unitCents: number
  sumCents: number
  categoryId?: string
  /** на сколько частей делим: 1..4 */
  split: number
  /** false — позицию не сохраняем (куплено не для себя) */
  included?: boolean
}

export interface BuiltEntry {
  amountCents: number
  title: string
  place?: string
  note?: string
  categoryId?: string
  split?: number
  /** индекс позиции — чтобы связать запись с позицией чека */
  itemIndex: number
}

export const MAX_SPLIT = 4

export function clampSplit(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX_SPLIT, Math.max(1, Math.round(value)))
}

export function isIncluded(item: DraftItem): boolean {
  return item.included !== false
}

/** Доля с округлением до копейки: 33,89 ÷ 2 = 16,95 (а не 16,945) */
export function shareCents(sumCents: number, split: number): number {
  const parts = clampSplit(split)
  if (parts === 1) return sumCents
  return Math.max(1, Math.round(sumCents / parts))
}

/** Записи, которые появятся в истории: по одной на включённую позицию */
export function buildEntries(items: DraftItem[], place?: string): BuiltEntry[] {
  const included = items.filter(isIncluded)
  return included.map((item, index) => {
    const split = clampSplit(item.split)
    const entry: BuiltEntry = {
      amountCents: shareCents(item.sumCents, split),
      title: item.name.trim() || `Позиция ${index + 1}`,
      itemIndex: index,
    }
    if (place?.trim()) entry.place = place.trim()
    if (split > 1) {
      entry.split = split
      entry.note = `1/${split} от ${formatCents(item.sumCents)}`
    }
    if (item.categoryId) entry.categoryId = item.categoryId
    return entry
  })
}

/** Суммы для подписи под списком */
export function totalsOf(items: DraftItem[]): {
  /** сумма всех позиций чека (для сверки с итогом) */
  itemsCents: number
  /** сумма исключённых позиций */
  excludedCents: number
  /** сколько реально сохраним (с учётом деления) */
  shareCents: number
  /** сколько позиций сохраним */
  includedCount: number
} {
  let itemsTotal = 0
  let excludedTotal = 0
  let shareTotal = 0
  let includedCount = 0

  for (const item of items) {
    itemsTotal += item.sumCents
    if (!isIncluded(item)) {
      excludedTotal += item.sumCents
      continue
    }
    includedCount += 1
    shareTotal += shareCents(item.sumCents, item.split)
  }

  return { itemsCents: itemsTotal, excludedCents: excludedTotal, shareCents: shareTotal, includedCount }
}

function formatCents(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',') + ' ₽'
}
