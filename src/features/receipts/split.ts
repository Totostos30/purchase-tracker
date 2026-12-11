/**
 * Позиции чека: каждая сохраняется отдельной покупкой. Моя доля — в расходы,
 * доли выбранных членов семьи — в долги.
 */

import type { FamilyMember } from '@/db/types'
import { formatMoney } from '@/lib/money'
import { splitEqually } from '@/features/family/split'

export interface DraftItem {
  name: string
  qty: number
  unitCents: number
  sumCents: number
  categoryId?: string
  /** с кем делим именно эту позицию (без меня) */
  memberIds: string[]
  /** false — позицию не сохраняем (куплено не для себя) */
  included?: boolean
}

export interface BuiltEntry {
  amountCents: number
  title: string
  note?: string
  categoryId?: string
  /** полная сумма позиции: amountCents — только моя доля */
  familyTotalCents?: number
  /** доли остальных участников */
  memberShares: { memberId: string; amountCents: number }[]
  /** индекс позиции — чтобы связать запись с позицией чека */
  itemIndex: number
}

export function isIncluded(item: DraftItem): boolean {
  return item.included !== false
}

/** Записи, которые появятся в истории: по одной на включённую позицию */
export function buildEntries(items: DraftItem[], members: readonly FamilyMember[]): BuiltEntry[] {
  const byId = new Map(members.map((member) => [member.id, member]))
  const result: BuiltEntry[] = []

  items.forEach((item, sourceIndex) => {
    if (!isIncluded(item)) return
    const memberIds = item.memberIds.filter((id) => byId.has(id))
    const split = splitEqually(item.sumCents, memberIds)
    const names = memberIds
      .map((id) => byId.get(id)?.name)
      .filter((name): name is string => Boolean(name))
      .join(', ')

    const entry: BuiltEntry = {
      amountCents: split.myCents,
      title: item.name.trim() || `Позиция ${sourceIndex + 1}`,
      memberShares: split.shares,
      itemIndex: sourceIndex,
    }
    if (memberIds.length > 0) {
      entry.familyTotalCents = item.sumCents
      entry.note = `1/${memberIds.length + 1} от ${formatMoney(item.sumCents)}${names ? ` · ${names}` : ''}`
    }
    if (item.categoryId) entry.categoryId = item.categoryId
    result.push(entry)
  })

  return result
}

/** Суммы для подписи под списком */
export function totalsOf(items: DraftItem[]): {
  /** сумма всех позиций чека (для сверки с итогом) */
  itemsCents: number
  /** сумма исключённых позиций */
  excludedCents: number
  /** сколько реально сохраню я (моя доля) */
  shareCents: number
  /** сколько уйдёт в долги семье */
  debtCents: number
  /** сколько позиций сохраним */
  includedCount: number
} {
  let itemsTotal = 0
  let excludedTotal = 0
  let shareTotal = 0
  let debtTotal = 0
  let includedCount = 0

  for (const item of items) {
    itemsTotal += item.sumCents
    if (!isIncluded(item)) {
      excludedTotal += item.sumCents
      continue
    }
    includedCount += 1
    const split = splitEqually(item.sumCents, item.memberIds)
    shareTotal += split.myCents
    debtTotal += split.shares.reduce((sum, share) => sum + share.amountCents, 0)
  }

  return {
    itemsCents: itemsTotal,
    excludedCents: excludedTotal,
    shareCents: shareTotal,
    debtCents: debtTotal,
    includedCount,
  }
}
