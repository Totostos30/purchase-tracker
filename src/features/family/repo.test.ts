import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import type { Entry, FamilyMember } from '@/db/types'
import { deleteEntries } from '@/db/repo'
import {
  FamilyError,
  addFamilyDebts,
  deleteFamilyMember,
  memberHasFamilyHistory,
  removeFamilyDebts,
  settleFamilyMember,
} from '@/features/family/repo'

const now = Date.now()

const member = (id: string, name: string): FamilyMember => ({
  id,
  name,
  archived: 0,
  sort: 1,
  createdAt: now,
  updatedAt: now,
})

const entry = (id: string, amountCents: number, date = '2026-12-10'): Entry => ({
  id,
  kind: 'expense',
  amountCents,
  date,
  createdAt: now,
  updatedAt: now,
  source: 'manual',
})

beforeEach(async () => {
  await db.open()
  await db.familyMembers.clear()
  await db.familyShares.clear()
  await db.loans.clear()
  await db.entries.clear()
  await db.familyMembers.bulkAdd([member('m1', 'Аня'), member('m2', 'Петя')])
})

describe('семейные доли и долги', () => {
  it('создаёт доли и агрегирует долг по человеку', async () => {
    await db.entries.bulkAdd([entry('e1', 1000), entry('e2', 500)])
    await addFamilyDebts([
      { entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] },
      { entryId: 'e2', totalCents: 500, date: '2026-12-10', memberIds: ['m1', 'm2'] },
    ])

    const shares = await db.familyShares.toArray()
    expect(shares).toHaveLength(3)
    expect(
      shares
        .filter((share) => share.memberId === 'm1')
        .map((share) => share.amountCents)
        .sort((a, b) => b - a),
    ).toEqual([500, 167])
    expect(shares.filter((share) => share.memberId === 'm2').map((share) => share.amountCents)).toEqual([166])

    const loans = await db.loans.toArray()
    const anya = loans.find((loan) => loan.memberId === 'm1')
    expect(anya?.principalCents).toBe(667)
    expect(anya?.source).toBe('family')
    expect(anya?.status).toBe('open')
  })

  it('долг закрывается только целиком и одной записью возврата', async () => {
    await db.entries.add(entry('e1', 1000))
    await addFamilyDebts([{ entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] }])

    const amount = await settleFamilyMember('m1')
    expect(amount).toBe(500)

    const repay = await db.entries.where('kind').equals('loan_out_back').toArray()
    expect(repay).toHaveLength(1)
    expect(repay[0]!.amountCents).toBe(500)
    const loan = await db.loans.where('memberId').equals('m1').first()
    expect(loan?.status).toBe('closed')
    expect(await db.familyShares.count()).toBe(1)
  })

  it('после возврата покупку нельзя удалить и долг не пересобирается', async () => {
    await db.entries.add(entry('e1', 1000))
    await addFamilyDebts([{ entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] }])
    await settleFamilyMember('m1')

    await expect(removeFamilyDebts('e1')).rejects.toBeInstanceOf(FamilyError)
    expect(await db.familyShares.count()).toBe(1)
  })

  it('удаление покупки снимает доли и уменьшает долг, пока не вернули', async () => {
    await db.entries.bulkAdd([entry('e1', 1000), entry('e2', 500)])
    await addFamilyDebts([
      { entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] },
      { entryId: 'e2', totalCents: 500, date: '2026-12-10', memberIds: ['m1'] },
    ])
    await removeFamilyDebts('e2')
    const loan = await db.loans.where('memberId').equals('m1').first()
    expect(loan?.principalCents).toBe(500)
    expect(await db.familyShares.where('entryId').equals('e2').count()).toBe(0)
  })

  it('члена семьи с историей удалить нельзя, без истории — можно', async () => {
    await db.entries.add(entry('e1', 1000))
    await addFamilyDebts([{ entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] }])
    expect(await memberHasFamilyHistory('m1')).toBe(true)
    expect(await deleteFamilyMember('m1')).toBe('blocked')
    expect(await deleteFamilyMember('m2')).toBe('deleted')

    // Долг закрыт: человек уходит в архив, история остаётся
    await settleFamilyMember('m1')
    expect(await deleteFamilyMember('m1')).toBe('archived')
    expect((await db.familyMembers.get('m1'))?.archived).toBe(1)
  })

  it('удаление операции возврата возвращает долг', async () => {
    await db.entries.add(entry('e1', 1000))
    await addFamilyDebts([{ entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] }])
    await settleFamilyMember('m1')

    const repayment = (await db.entries.where('kind').equals('loan_out_back').toArray())[0]!
    await deleteEntries([repayment.id])

    const loan = await db.loans.where('memberId').equals('m1').first()
    expect(loan?.status).toBe('open')
    expect(await db.entries.where('kind').equals('loan_out_back').count()).toBe(0)
  })

  it('удаление покупки после возврата отменяет возврат и снимает доли', async () => {
    await db.entries.add(entry('e1', 1000))
    await addFamilyDebts([{ entryId: 'e1', totalCents: 1000, date: '2026-12-10', memberIds: ['m1'] }])
    await settleFamilyMember('m1')

    await deleteEntries(['e1'])
    expect(await db.entries.get('e1')).toBeUndefined()
    expect(await db.familyShares.where('entryId').equals('e1').count()).toBe(0)
    expect(await db.entries.where('kind').equals('loan_out_back').count()).toBe(0)
    expect(await db.loans.where('memberId').equals('m1').count()).toBe(0)
  })

  it('удаление операции займа убирает сам заём и его платежи', async () => {
    await db.loans.add({
      id: 'l1',
      person: 'Вася',
      direction: 'given',
      principalCents: 1000,
      date: '2026-12-10',
      status: 'closed',
      createdAt: 1,
      updatedAt: 1,
    })
    await db.entries.add(entry('loan-create', 1000))
    await db.entries.update('loan-create', { kind: 'loan_out', loanId: 'l1' })
    await db.entries.add(entry('loan-repay', 1000))
    await db.entries.update('loan-repay', { kind: 'loan_out_back', loanId: 'l1' })

    await deleteEntries(['loan-create'])
    expect(await db.loans.get('l1')).toBeUndefined()
    expect(await db.entries.count()).toBe(0)
  })
})
