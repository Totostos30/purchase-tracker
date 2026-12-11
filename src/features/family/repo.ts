import { db } from '@/db/db'
import type { FamilyMember, FamilyShare, Loan } from '@/db/types'
import { todayISO } from '@/lib/date'
import { newId } from '@/lib/ids'
import { splitEqually } from '@/features/family/split'

/** Ошибки семейных операций: показываем понятный текст, а не «что-то пошло не так» */
export class FamilyError extends Error {
  code: 'repaid' | 'missing-member'

  constructor(code: 'repaid' | 'missing-member', message: string) {
    super(message)
    this.name = 'FamilyError'
    this.code = code
  }
}

export interface FamilyDebtInput {
  entryId: string
  /** полная сумма покупки до деления */
  totalCents: number
  /** дата покупки (YYYY-MM-DD) — она же дата долга */
  date: string
  memberIds: string[]
}

const REPAY_KIND = 'loan_out_back' as const

async function repaidCents(loanId: string): Promise<number> {
  const entries = await db.entries.where('loanId').equals(loanId).toArray()
  return entries
    .filter((entry) => entry.kind === REPAY_KIND)
    .reduce((sum, entry) => sum + entry.amountCents, 0)
}

async function findOpenFamilyLoan(memberId: string): Promise<Loan | undefined> {
  return db.loans
    .where('memberId')
    .equals(memberId)
    .filter((loan) => loan.source === 'family' && loan.status === 'open')
    .first()
}

/** Добавить доли по покупкам (внутри уже открытой транзакции) */
async function addSharesTx(
  rows: readonly FamilyDebtInput[],
  members: Map<string, FamilyMember>,
): Promise<void> {
  const now = Date.now()
  for (const row of rows) {
    if (row.memberIds.length === 0) continue
    const split = splitEqually(row.totalCents, row.memberIds)
    for (const share of split.shares) {
      const member = members.get(share.memberId)
      if (!member) continue

      let loan = await findOpenFamilyLoan(member.id)
      if (!loan) {
        loan = {
          id: newId(),
          person: member.name,
          direction: 'given',
          principalCents: share.amountCents,
          date: row.date,
          status: 'open',
          createdAt: now,
          updatedAt: now,
          memberId: member.id,
          source: 'family',
        }
        await db.loans.add(loan)
      } else {
        await db.loans.update(loan.id, {
          principalCents: loan.principalCents + share.amountCents,
          updatedAt: now,
        })
      }

      const record: FamilyShare = {
        id: newId(),
        entryId: row.entryId,
        memberId: member.id,
        loanId: loan.id,
        amountCents: share.amountCents,
        createdAt: now,
      }
      await db.familyShares.add(record)
    }
  }
}

/** Снять доли покупки; если по долгу уже возвращали — не даём разрушить расчёт */
async function removeSharesTx(entryId: string): Promise<void> {
  const shares = await db.familyShares.where('entryId').equals(entryId).toArray()
  const now = Date.now()

  for (const share of shares) {
    const loan = await db.loans.get(share.loanId)
    if (!loan) {
      await db.familyShares.delete(share.id)
      continue
    }
    const repaid = await repaidCents(loan.id)
    if (repaid > 0) {
      throw new FamilyError(
        'repaid',
        'По этому долгу уже вернули деньги — покупку нельзя изменить или удалить.',
      )
    }

    const nextPrincipal = loan.principalCents - share.amountCents
    if (nextPrincipal > 0) {
      await db.loans.update(loan.id, { principalCents: nextPrincipal, updatedAt: now })
    } else {
      await db.loans.delete(loan.id)
    }
    await db.familyShares.delete(share.id)
  }
}

/** Сохранить доли для новых покупок (одна или несколько позиций чека) */
export async function addFamilyDebts(rows: FamilyDebtInput[]): Promise<void> {
  const withMembers = rows.filter((row) => row.memberIds.length > 0)
  if (withMembers.length === 0) return

  await db.transaction(
    'rw',
    [db.loans, db.familyShares, db.familyMembers],
    async () => {
      const ids = [...new Set(withMembers.flatMap((row) => row.memberIds))]
      const loaded = await db.familyMembers.bulkGet(ids)
      const members = new Map<string, FamilyMember>()
      loaded.forEach((member) => {
        if (member) members.set(member.id, member)
      })
      await addSharesTx(withMembers, members)
    },
  )
}

/** Убрать доли покупки (при удалении/изменении покупки) */
export async function removeFamilyDebts(entryId: string): Promise<void> {
  await db.transaction('rw', [db.loans, db.familyShares, db.entries], async () => {
    await removeSharesTx(entryId)
  })
}

/**
 * Пересобрать доли покупки: старые снимаются, новые создаются.
 * Возврат по долгу блокирует изменение.
 */
export async function replaceFamilyDebts(input: FamilyDebtInput): Promise<void> {
  await db.transaction(
    'rw',
    [db.loans, db.familyShares, db.familyMembers, db.entries],
    async () => {
      await removeSharesTx(input.entryId)
      if (input.memberIds.length === 0) return
      const loaded = await db.familyMembers.bulkGet(input.memberIds)
      const members = new Map<string, FamilyMember>()
      loaded.forEach((member) => {
        if (member) members.set(member.id, member)
      })
      await addSharesTx([input], members)
    },
  )
}

/**
 * Вернуть долг человека целиком: каждый открытый семейный заём закрывается
 * одной записью возврата. Частичных возвратов у семьи нет.
 */
export async function settleFamilyMember(memberId: string): Promise<number> {
  const now = Date.now()
  const today = todayISO()

  return db.transaction('rw', [db.loans, db.entries], async () => {
    const loans = await db.loans
      .where('memberId')
      .equals(memberId)
      .filter((loan) => loan.source === 'family' && loan.status === 'open')
      .toArray()

    let total = 0
    for (const loan of loans) {
      const repaid = await repaidCents(loan.id)
      const outstanding = Math.max(0, loan.principalCents - repaid)
      if (outstanding <= 0) continue

      await db.entries.add({
        id: newId(),
        kind: REPAY_KIND,
        amountCents: outstanding,
        date: today,
        createdAt: now,
        updatedAt: now,
        loanId: loan.id,
        note: loan.person,
        source: 'manual',
      })
      await db.loans.update(loan.id, { status: 'closed', updatedAt: now })
      total += outstanding
    }
    return total
  })
}

/** Есть ли у человека история долей/долгов (удалять такого нельзя) */
export async function memberHasFamilyHistory(memberId: string): Promise<boolean> {
  const [shares, loans] = await Promise.all([
    db.familyShares.where('memberId').equals(memberId).count(),
    db.loans.where('memberId').equals(memberId).count(),
  ])
  return shares > 0 || loans > 0
}

/**
 * Отменить полный возврат семейного долга: удаляем операции возврата,
 * заём снова открывается, покупки снова можно править/удалять.
 */
export async function cancelFamilyRepayment(loanId: string): Promise<boolean> {
  return db.transaction('rw', [db.loans, db.entries], async () => {
    const loan = await db.loans.get(loanId)
    if (!loan || loan.source !== 'family' || loan.status !== 'closed') return false

    const repayments = await db.entries
      .where('loanId')
      .equals(loanId)
      .filter((entry) => entry.kind === REPAY_KIND)
      .toArray()
    if (repayments.length === 0) return false

    await db.entries.bulkDelete(repayments.map((entry) => entry.id))
    await db.loans.update(loanId, { status: 'open', updatedAt: Date.now() })
    return true
  })
}

/** Переименование: обновляем имя и в открытых семейных долгах */
export async function renameFamilyMember(memberId: string, name: string): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', [db.familyMembers, db.loans], async () => {
    await db.familyMembers.update(memberId, { name, updatedAt: now })
    await db.loans
      .where('memberId')
      .equals(memberId)
      .filter((loan) => loan.source === 'family' && loan.status === 'open')
      .modify({ person: name, updatedAt: now })
  })
}

/** Удалить члена семьи можно, только если по нему нет долей и долгов */
export async function deleteFamilyMember(
  memberId: string,
): Promise<'deleted' | 'archived' | 'blocked'> {
  const openLoans = await db.loans
    .where('memberId')
    .equals(memberId)
    .filter((loan) => loan.source === 'family' && loan.status === 'open')
    .count()
  if (openLoans > 0) return 'blocked'

  if (await memberHasFamilyHistory(memberId)) {
    await db.familyMembers.update(memberId, { archived: 1, updatedAt: Date.now() })
    return 'archived'
  }

  await db.familyMembers.delete(memberId)
  return 'deleted'
}

/** Вернуть человека из архива (история долгов остаётся) */
export async function restoreFamilyMember(memberId: string): Promise<void> {
  await db.familyMembers.update(memberId, { archived: 0, updatedAt: Date.now() })
}
