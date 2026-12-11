import { db } from '@/db/db'
import { newId } from '@/lib/ids'
import { todayISO, type ISODate } from '@/lib/date'
import type {
  Category,
  CategoryKind,
  Entry,
  EntryKind,
  Group,
  Loan,
  LoanDirection,
  Pot,
} from '@/db/types'

/* ------------------------------- Записи ------------------------------- */

export interface NewEntry {
  kind: EntryKind
  amountCents: number
  date?: ISODate
  categoryId?: string
  groupId?: string
  potId?: string
  loanId?: string
  /** название записи: позиция чека или ввод пользователя */
  title?: string
  /** на сколько частей поделили покупку (1 — целиком) */
  split?: number
  /** полная сумма покупки до деления с семьёй */
  familyTotalCents?: number
  note?: string
  tags?: string[]
  source?: Entry['source']
  receiptId?: string
  createdAt?: number
}

function makeEntry(input: NewEntry, now: number): Entry {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error('Сумма должна быть положительным целым числом копеек')
  }
  const entry: Entry = {
    id: newId(),
    kind: input.kind,
    amountCents: input.amountCents,
    date: input.date ?? todayISO(),
    createdAt: input.createdAt ?? now,
    updatedAt: now,
    source: input.source ?? 'manual',
  }
  if (input.categoryId) entry.categoryId = input.categoryId
  if (input.groupId) entry.groupId = input.groupId
  if (input.potId) entry.potId = input.potId
  if (input.loanId) entry.loanId = input.loanId
  if (input.title) entry.title = input.title
  if (input.split && input.split > 1) entry.split = input.split
  if (input.familyTotalCents) entry.familyTotalCents = input.familyTotalCents
  if (input.note) entry.note = input.note
  if (input.tags?.length) entry.tags = input.tags
  if (input.receiptId) entry.receiptId = input.receiptId
  return entry
}

export async function addEntry(input: NewEntry): Promise<string> {
  const entry = makeEntry(input, Date.now())
  await db.entries.add(entry)
  return entry.id
}

/** Пакетная вставка: чек сохраняется как несколько записей одной транзакцией */
export async function addEntriesBulk(inputs: NewEntry[]): Promise<string[]> {
  if (inputs.length === 0) return []
  const now = Date.now()
  const rows = inputs.map((input, index) => makeEntry(input, now + index))
  await db.entries.bulkAdd(rows)
  return rows.map((row) => row.id)
}

export async function updateEntry(id: string, patch: Partial<Entry>): Promise<void> {
  await db.entries.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteEntry(id: string): Promise<void> {
  await deleteEntriesWithEffects([id])
}

export async function deleteEntries(ids: string[]): Promise<void> {
  await deleteEntriesWithEffects(ids)
}

/**
 * Удаление с побочными эффектами:
 * - возврат долга (loan_out_back/loan_in_repaid) удаляется — долг снова открыт;
 * - удаление самой операции долга (loan_out/loan_in) убирает заём и его платежи;
 * - удаление покупки с семейными долями снимает доли; если по ним уже
 *   возвращали деньги, возврат отменяется и долг снова становится открытым.
 */
async function deleteEntriesWithEffects(ids: string[]): Promise<void> {
  if (ids.length === 0) return

  await db.transaction('rw', [db.entries, db.loans, db.familyShares, db.receiptItems], async () => {
    const now = Date.now()
    const rows = await db.entries.bulkGet(ids)
    const toDelete = new Set(ids)

    for (const entry of rows) {
      if (!entry) continue

      // Удалили операцию возврата — долг возвращается
      if (
        entry.loanId &&
        (entry.kind === 'loan_out_back' || entry.kind === 'loan_in_repaid')
      ) {
        const loan = await db.loans.get(entry.loanId)
        if (loan && loan.status === 'closed') {
          await db.loans.update(loan.id, { status: 'open', updatedAt: now })
        }
      }

      // Удалили саму операцию займа — удаляем заём и все его платежи
      if (entry.loanId && (entry.kind === 'loan_out' || entry.kind === 'loan_in')) {
        const loan = await db.loans.get(entry.loanId)
        if (loan) {
          const linked = await db.entries.where('loanId').equals(loan.id).toArray()
          linked.forEach((row) => toDelete.add(row.id))
          await db.loans.delete(loan.id)
        }
      }

      // Семейные доли покупки: снимаем и корректируем/закрываем заём
      const shares = await db.familyShares.where('entryId').equals(entry.id).toArray()
      for (const share of shares) {
        const loan = await db.loans.get(share.loanId)
        if (loan) {
          const repayments = await db.entries
            .where('loanId')
            .equals(loan.id)
            .filter((row) => row.kind === 'loan_out_back')
            .toArray()
          if (repayments.length > 0) {
            repayments.forEach((row) => toDelete.add(row.id))
            await db.loans.update(loan.id, { status: 'open', updatedAt: now })
          }

          const nextPrincipal = loan.principalCents - share.amountCents
          if (nextPrincipal > 0) {
            await db.loans.update(loan.id, {
              principalCents: nextPrincipal,
              updatedAt: now,
            })
          } else {
            await db.loans.delete(loan.id)
          }
        }
        await db.familyShares.delete(share.id)
      }
    }

    const finalIds = [...toDelete]
    await db.receiptItems.where('entryId').anyOf(finalIds).delete()
    await db.entries.bulkDelete(finalIds)
  })
}

/** Все записи в диапазоне дат включительно, новые сверху */
export function entriesBetween(from: ISODate, to: ISODate, limit?: number) {
  const query = db.entries.where('date').between(from, to, true, true).reverse()
  return limit ? query.limit(limit).toArray() : query.toArray()
}

/** Прикрепить записи к группе (или открепить, если groupId === null) */
export async function assignToGroup(entryIds: string[], groupId: string | null): Promise<void> {
  if (entryIds.length === 0) return
  const now = Date.now()
  await db.transaction('rw', db.entries, async () => {
    await db.entries
      .where('id')
      .anyOf(entryIds)
      .modify((e) => {
        if (groupId) e.groupId = groupId
        else delete e.groupId
        e.updatedAt = now
      })
  })
}

/* ------------------------------ Категории ------------------------------ */

export function categoriesOf(kind?: CategoryKind) {
  return db.categories.toArray().then((list) => {
    const scoped = kind ? list.filter((c) => c.kind === kind) : list
    return scoped.sort((a, b) => a.sort - b.sort)
  })
}

export function allCategories() {
  return db.categories.toArray()
}

export async function addCategory(input: {
  name: string
  icon: string
  color: string
  kind: CategoryKind
}): Promise<string> {
  const sort = await nextSort('categories', input.kind)
  const category: Category = {
    id: newId(),
    name: input.name.trim(),
    icon: input.icon,
    color: input.color,
    kind: input.kind,
    sort,
    archived: 0,
  }
  await db.categories.add(category)
  return category.id
}

export async function updateCategory(id: string, patch: Partial<Category>): Promise<void> {
  await db.categories.update(id, patch)
}

/** Архив вместо удаления: прошлые траты сохраняют свою категорию */
export async function archiveCategory(id: string): Promise<void> {
  await db.categories.update(id, { archived: 1 })
}

export async function unarchiveCategory(id: string): Promise<void> {
  await db.categories.update(id, { archived: 0 })
}

async function nextSort(table: 'categories' | 'pots', kind?: CategoryKind): Promise<number> {
  if (table === 'pots') {
    const pots = await db.pots.toArray()
    return pots.reduce((max, p) => Math.max(max, p.sort), 0) + 10
  }
  const cats = await db.categories.toArray()
  const scoped = kind ? cats.filter((c) => c.kind === kind) : cats
  return scoped.reduce((max, c) => Math.max(max, c.sort), 0) + 10
}

/* -------------------------------- Группы ------------------------------- */

export async function createGroup(input: {
  title: string
  icon?: string
  color?: string
  note?: string
  entryIds?: string[]
}): Promise<string> {
  const now = Date.now()
  const group: Group = { id: newId(), title: input.title.trim(), createdAt: now, updatedAt: now }
  if (input.icon) group.icon = input.icon
  if (input.color) group.color = input.color
  if (input.note) group.note = input.note

  await db.transaction('rw', db.groups, db.entries, async () => {
    await db.groups.add(group)
    if (input.entryIds?.length) {
      for (const id of input.entryIds) {
        await db.entries.update(id, { groupId: group.id, updatedAt: now })
      }
    }
  })
  return group.id
}

export async function updateGroup(id: string, patch: Partial<Group>): Promise<void> {
  await db.groups.update(id, { ...patch, updatedAt: Date.now() })
}

/** «Распустить» группу: записи остаются, связь убирается */
export async function dissolveGroup(id: string): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.groups, db.entries, async () => {
    await db.entries
      .where('groupId')
      .equals(id)
      .modify((e) => {
        delete e.groupId
        e.updatedAt = now
      })
    await db.groups.delete(id)
  })
}

export async function groupEntries(groupId: string): Promise<Entry[]> {
  return db.entries.where('groupId').equals(groupId).toArray()
}

/* ------------------------------- Копилки ------------------------------- */

export async function createPot(input: {
  title: string
  icon: string
  color: string
  targetCents?: number
}): Promise<string> {
  const now = Date.now()
  const pot: Pot = {
    id: newId(),
    title: input.title.trim(),
    icon: input.icon,
    color: input.color,
    targetCents: input.targetCents ?? 0,
    sort: await nextSort('pots'),
    archived: 0,
    createdAt: now,
    updatedAt: now,
  }
  await db.pots.add(pot)
  return pot.id
}

export async function updatePot(id: string, patch: Partial<Pot>): Promise<void> {
  await db.pots.update(id, { ...patch, updatedAt: Date.now() })
}

/* -------------------------------- Долги -------------------------------- */

export async function createLoan(input: {
  person: string
  direction: LoanDirection
  principalCents: number
  date?: ISODate
  dueDate?: ISODate
  note?: string
}): Promise<string> {
  const now = Date.now()
  const loan: Loan = {
    id: newId(),
    person: input.person.trim(),
    direction: input.direction,
    principalCents: input.principalCents,
    date: input.date ?? todayISO(),
    status: 'open',
    createdAt: now,
    updatedAt: now,
  }
  if (input.dueDate) loan.dueDate = input.dueDate
  if (input.note) loan.note = input.note

  await db.transaction('rw', db.loans, db.entries, async () => {
    await db.loans.add(loan)
    // Сама выдача денег — сразу запись в ленте
    await addEntry({
      kind: input.direction === 'given' ? 'loan_out' : 'loan_in',
      amountCents: input.principalCents,
      date: loan.date,
      loanId: loan.id,
      note: input.direction === 'given' ? `Дал в долг: ${loan.person}` : `Занял у: ${loan.person}`,
      source: 'manual',
    })
  })
  return loan.id
}

export async function updateLoan(id: string, patch: Partial<Loan>): Promise<void> {
  await db.loans.update(id, { ...patch, updatedAt: Date.now() })
}
