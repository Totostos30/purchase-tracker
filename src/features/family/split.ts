/**
 * Деление покупки с семьёй: ровно поровну между мной и выбранными людьми.
 *
 * Сумма должна сойтись копейка в копейку: базовые доли — floor, остаток
 * раздаём по одной копейке, начиная с меня. Участники с нулевой долей
 * не допускаются — сумма должна быть не меньше числа участников.
 */

export const MAX_FAMILY_MEMBERS = 12

export interface FamilySharePart {
  memberId: string
  amountCents: number
}

export interface FamilySplit {
  /** моя доля — именно она попадёт в расходы */
  myCents: number
  /** доли остальных участников — они уйдут в долги */
  shares: FamilySharePart[]
}

export function minFamilyTotalCents(memberIds: readonly string[]): number {
  return memberIds.length + 1
}

export function splitEqually(totalCents: number, memberIds: readonly string[]): FamilySplit {
  const unique = [...new Set(memberIds)]
  if (unique.length === 0) return { myCents: totalCents, shares: [] }

  const participants = unique.length + 1
  if (!Number.isInteger(totalCents) || totalCents < participants) {
    throw new Error('Сумма слишком маленькая для деления')
  }

  const base = Math.floor(totalCents / participants)
  let remainder = totalCents - base * participants
  const amounts = Array.from({ length: participants }, () => base)
  for (let index = 0; index < participants && remainder > 0; index += 1) {
    amounts[index] = (amounts[index] ?? base) + 1
    remainder -= 1
  }

  return {
    myCents: amounts[0] ?? totalCents,
    shares: unique.map((memberId, index) => ({
      memberId,
      amountCents: amounts[index + 1] ?? base,
    })),
  }
}
