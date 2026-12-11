import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import type { Entry, Loan } from '@/db/types'
import { settleFamilyMember } from '@/features/family/repo'
import { cancelFamilyRepayment } from '@/features/family/repo'
import {
  LoanCreateSheet,
  LoanRepaySheet,
  type LoanRepayTarget,
} from '@/features/money/LoanSheets'
import {
  EASE_ENTER,
  EmptyState,
  MoneySummary,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
  plural,
} from '@/features/money/parts'
import { dayMonth, todayISO } from '@/lib/date'
import { loanState, type LoanState } from '@/lib/ledger'
import { formatAmount, formatMoney } from '@/lib/money'
import { Icon } from '@/ui/Icon'
import { currencySymbol } from '@/lib/currency'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { useReveal } from '@/ui/useReveal'

interface LoanRow {
  loan: Loan
  state: LoanState
}

interface FamilyShareRow {
  id: string
  amountCents: number
  entry?: Entry
}

interface FamilyDebtRow {
  memberId: string
  person: string
  outstandingCents: number
  shares: FamilyShareRow[]
}

interface ClosedFamilyRow {
  loan: Loan
  person: string
  shares: FamilyShareRow[]
  paidCents: number
  paidAt?: string
}

export function DebtsTab() {
  const today = todayISO()
  const [createOpen, setCreateOpen] = useState(false)
  const [repay, setRepay] = useState<LoanRepayTarget | null>(null)
  const [repayOpen, setRepayOpen] = useState(false)
  const [expandedFamily, setExpandedFamily] = useState<string | null>(null)
  const [familyRepay, setFamilyRepay] = useState<FamilyDebtRow | null>(null)
  const [showClosed, setShowClosed] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<ClosedFamilyRow | null>(null)

  const loans = useLiveQuery(() => db.loans.toArray(), [])
  const payments = useLiveQuery(
    () => db.entries.toCollection().filter((entry) => Boolean(entry.loanId)).toArray(),
    [],
  )
  const familyMembers = useLiveQuery(() => db.familyMembers.toArray(), [])
  const familyShares = useLiveQuery(() => db.familyShares.toArray(), [])
  const shareEntries = useLiveQuery(
    async () => {
      const shares = await db.familyShares.toArray()
      const ids = [...new Set(shares.map((share) => share.entryId))]
      if (ids.length === 0) return [] as Entry[]
      return db.entries.where('id').anyOf(ids).toArray()
    },
    [],
    [] as Entry[],
  )

  /** Долг считается открытым, пока есть остаток — статус в базе лишь кэш */
  const rows = useMemo<LoanRow[]>(() => {
    const list: LoanRow[] = []
    const entries: Entry[] = payments ?? []
    for (const loan of loans ?? []) {
      if (loan.source === 'family') continue
      const state = loanState(loan, entries, today)
      if (state.outstandingCents <= 0) continue
      list.push({ loan, state })
    }
    return list
  }, [loans, payments, today])

  /** Погашенные семейные долги: можно раскрыть «За что» и отменить возврат */
  const closedFamilyRows = useMemo<ClosedFamilyRow[]>(() => {
    const entriesById = new Map((shareEntries ?? []).map((entry) => [entry.id, entry]))
    const membersById = new Map((familyMembers ?? []).map((member) => [member.id, member]))
    const repaymentsByLoan = new Map<string, Entry[]>()
    for (const entry of payments ?? []) {
      if (entry.kind !== 'loan_out_back' || !entry.loanId) continue
      const list = repaymentsByLoan.get(entry.loanId) ?? []
      list.push(entry)
      repaymentsByLoan.set(entry.loanId, list)
    }

    return (loans ?? [])
      .filter((loan) => loan.source === 'family' && loan.status === 'closed')
      .map((loan) => {
        const shares = (familyShares ?? [])
          .filter((share) => share.loanId === loan.id)
          .map<FamilyShareRow>((share) => ({
            id: share.id,
            amountCents: share.amountCents,
            entry: entriesById.get(share.entryId),
          }))
        const repayments = repaymentsByLoan.get(loan.id) ?? []
        const paidCents = repayments.reduce((sum, entry) => sum + entry.amountCents, 0)
        const paidAt = repayments
          .map((entry) => entry.date)
          .sort()
          .at(-1)
        const person =
          membersById.get(loan.memberId ?? '')?.name ??
          loan.person ??
          'Семья'
        return { loan, person, shares, paidCents, ...(paidAt ? { paidAt } : {}) }
      })
      .filter((row) => row.shares.length > 0 && row.paidCents > 0)
      .sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
  }, [loans, familyMembers, familyShares, shareEntries, payments])
  const familyRows = useMemo<FamilyDebtRow[]>(() => {
    const entriesById = new Map((shareEntries ?? []).map((entry) => [entry.id, entry]))
    const membersById = new Map((familyMembers ?? []).map((member) => [member.id, member]))
    const groups = new Map<string, { loans: Loan[]; shares: FamilyShareRow[] }>()

    for (const loan of loans ?? []) {
      if (loan.source !== 'family' || loan.status !== 'open') continue
      const key = loan.memberId ?? loan.id
      const group = groups.get(key) ?? { loans: [], shares: [] }
      group.loans.push(loan)
      groups.set(key, group)
    }
    for (const share of familyShares ?? []) {
      const group = groups.get(share.memberId)
      if (group) {
        group.shares.push({
          id: share.id,
          amountCents: share.amountCents,
          entry: entriesById.get(share.entryId),
        })
      }
    }

    return [...groups.entries()]
      .map(([memberId, group]) => {
        const person = membersById.get(memberId)?.name ?? group.loans[0]?.person ?? 'Семья'
        const outstandingCents = group.loans.reduce(
          (sum, loan) => sum + Math.max(0, loan.principalCents),
          0,
        )
        return {
          memberId,
          person,
          outstandingCents,
          shares: group.shares.sort(
            (a, b) => (a.entry?.date ?? '').localeCompare(b.entry?.date ?? ''),
          ),
        }
      })
      .filter((row) => row.outstandingCents > 0)
      .sort((a, b) => a.person.localeCompare(b.person))
  }, [loans, familyMembers, familyShares, shareEntries])

  const given = useMemo(
    () => sortRows(rows.filter((row) => row.loan.direction === 'given')),
    [rows],
  )
  const taken = useMemo(
    () => sortRows(rows.filter((row) => row.loan.direction === 'taken')),
    [rows],
  )

  const givenTotal =
    given.reduce((sum, row) => sum + row.state.outstandingCents, 0) +
    familyRows.reduce((sum, row) => sum + row.outstandingCents, 0)
  const takenTotal = taken.reduce((sum, row) => sum + row.state.outstandingCents, 0)

  function openRepay(row: LoanRow) {
    setRepay({ loan: row.loan, outstanding: row.state.outstandingCents })
    setRepayOpen(true)
  }

  const loaded = loans !== undefined && payments !== undefined
  const empty = loaded && given.length === 0 && taken.length === 0 && familyRows.length === 0

  return (
    <div className="pt-4">
      {!loaded ? null : empty ? (
        <>
          <MoneySummary
            label="Мне должны"
            value="0 ₽"
            valueClass="text-debt"
            caption="Своих долгов нет"
          />
          <EmptyState
            title="Долгов нет"
            text="Здесь появятся те, кому вы дали в долг, и те, кто дал вам."
            actionLabel="Добавить долг"
            onAction={() => setCreateOpen(true)}
          />
        </>
      ) : (
        <>
          <MoneySummary
            label="Мне должны"
            value={formatMoney(givenTotal)}
            valueClass="text-debt"
            caption={takenTotal > 0 ? `Я должен ${formatMoney(takenTotal)}` : 'Своих долгов нет'}
          />

          <div className="mt-4">
            <PrimaryButton onClick={() => setCreateOpen(true)}>
              <Icon name="plus" size={20} />
              Добавить долг
            </PrimaryButton>
          </div>

          {given.length > 0 || familyRows.length > 0 ? (
            <section className="mt-5" aria-label="Мне должны">
              <LoanHeading
                title="Мне должны"
                count={given.length + familyRows.length}
                totalCents={givenTotal}
              />
              <ul className="mt-2 space-y-3">
                {familyRows.map((row) => (
                  <FamilyLoanCard
                    key={row.memberId}
                    row={row}
                    expanded={expandedFamily === row.memberId}
                    onToggle={() =>
                      setExpandedFamily((prev) => (prev === row.memberId ? null : row.memberId))
                    }
                    onRepay={() => setFamilyRepay(row)}
                  />
                ))}
                {given.map((row, index) => (
                  <LoanCard key={row.loan.id} row={row} index={index} onRepay={openRepay} />
                ))}
              </ul>
            </section>
          ) : null}

          {taken.length > 0 && (
            <section className="mt-5" aria-label="Я должен">
              <LoanHeading title="Я должен" count={taken.length} totalCents={takenTotal} />
              <ul className="mt-2 space-y-3">
                {taken.map((row, index) => (
                  <LoanCard key={row.loan.id} row={row} index={index} onRepay={openRepay} />
                ))}
              </ul>
            </section>
          )}

          {closedFamilyRows.length > 0 && (
            <section className="mt-5" aria-label="Погашенные семейные долги">
              <button
                type="button"
                aria-expanded={showClosed}
                onClick={() => setShowClosed((value) => !value)}
                className="flex min-h-11 w-full items-baseline justify-between gap-3 px-1 pb-1 text-left"
              >
                <span className="text-caption font-medium text-ink-muted">
                  Погашенные семейные долги
                </span>
                <span className="text-caption text-ink-muted">
                  {closedFamilyRows.length}{' '}
                  {plural(closedFamilyRows.length, 'долг', 'долга', 'долгов')} ·{' '}
                  <span className="text-accent">
                    {showClosed ? 'Скрыть' : 'Показать'}
                  </span>
                </span>
              </button>
              {showClosed && (
                <ul className="mt-2 space-y-3">
                  {closedFamilyRows.map((row) => (
                    <ClosedFamilyCard
                      key={row.loan.id}
                      row={row}
                      onCancel={() => setCancelTarget(row)}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      <LoanCreateSheet open={createOpen} onClose={() => setCreateOpen(false)} />
      <LoanRepaySheet
        open={repayOpen}
        onClose={() => setRepayOpen(false)}
        target={repay}
      />
      <FamilyRepaySheet target={familyRepay} onClose={() => setFamilyRepay(null)} />
      <CancelFamilyRepaySheet target={cancelTarget} onClose={() => setCancelTarget(null)} />
    </div>
  )
}

function ClosedFamilyCard({
  row,
  onCancel,
}: {
  row: ClosedFamilyRow
  onCancel: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const sharesRef = useReveal<HTMLUListElement>(expanded)

  return (
    <li className="rounded-md border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-title font-semibold leading-6">{row.person}</h3>
            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-micro font-medium text-accent">
              Семья
            </span>
          </div>
          <p className="mt-0.5 text-caption text-ink-muted">
            Возвращён{row.paidAt ? ` ${dayMonth(row.paidAt)}` : ''}
          </p>
        </div>
        <p className="tnum shrink-0 whitespace-nowrap text-num-lg leading-[26px] text-ink-faint line-through">
          {formatMoney(row.paidCents)}
        </p>
      </div>

      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="mt-2 min-h-8 text-left text-caption text-ink-muted underline-offset-2 active:underline"
      >
        За что: {row.shares.length}{' '}
        {plural(row.shares.length, 'покупка', 'покупки', 'покупок')}
      </button>

      {expanded && (
        <ul ref={sharesRef} className="mt-2 overflow-hidden rounded-sm bg-surface-2">
          {row.shares.map((share, index) => (
            <li
              key={share.id}
              className={`flex items-baseline gap-2 px-3 py-2 ${
                index < row.shares.length - 1 ? 'border-b border-line/50' : ''
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-caption text-ink">
                  {share.entry?.title ?? 'Покупка'}
                </span>
                <span className="block text-micro text-ink-faint">
                  {share.entry ? dayMonth(share.entry.date) : '—'}
                </span>
              </span>
              <span className="tnum shrink-0 text-caption text-ink">
                {formatMoney(share.amountCents)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <SecondaryButton className="mt-3 w-full" onClick={onCancel}>
        Отменить возврат
      </SecondaryButton>
    </li>
  )
}

function CancelFamilyRepaySheet({
  target,
  onClose,
}: {
  target: ClosedFamilyRow | null
  onClose: () => void
}) {
  const [saving, setSaving] = useState(false)

  async function cancel() {
    if (!target || saving) return
    setSaving(true)
    try {
      const ok = await cancelFamilyRepayment(target.loan.id)
      toast.show(ok ? 'Возврат отменён — долг снова открыт' : 'Не удалось отменить возврат')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={target !== null} onClose={onClose} title="Отменить возврат?">
      <div className="pb-4">
        <p className="text-body text-ink">
          {target?.person} · <span className="tnum">{formatMoney(target?.paidCents ?? 0)}</span>
        </p>
        <p className="mt-1 text-caption leading-[1.45] text-ink-muted">
          Долг снова станет открытым, а покупки из списка «За что» — доступными для правки.
          Операция возврата будет удалена из истории.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void cancel()}
            className="min-h-[52px] flex-1 rounded-md bg-danger px-4 text-body font-medium text-ink-inverse disabled:opacity-40"
          >
            {saving ? 'Отменяем…' : 'Отменить возврат'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[52px] rounded-md px-4 text-body text-ink-muted disabled:opacity-40"
          >
            Оставить
          </button>
        </div>
      </div>
    </Sheet>
  )
}

function FamilyLoanCard({
  row,
  expanded,
  onToggle,
  onRepay,
}: {
  row: FamilyDebtRow
  expanded: boolean
  onToggle: () => void
  onRepay: () => void
}) {
  const sharesRef = useReveal<HTMLUListElement>(expanded)

  return (
    <li className="rounded-md border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-title font-semibold leading-6">{row.person}</h3>
            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-micro font-medium text-accent">
              Семья
            </span>
          </div>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="mt-0.5 min-h-8 text-left text-caption text-ink-muted underline-offset-2 active:underline"
          >
            За что: {row.shares.length}{' '}
            {plural(row.shares.length, 'покупка', 'покупки', 'покупок')}
          </button>
        </div>
        <p className="tnum shrink-0 whitespace-nowrap text-num-lg leading-[26px] text-debt">
          {formatMoney(row.outstandingCents)}
        </p>
      </div>

      {expanded && (
        <ul ref={sharesRef} className="mt-3 overflow-hidden rounded-sm bg-surface-2">
          {row.shares.map((share, index) => (
            <li
              key={share.id}
              className={`flex items-baseline gap-2 px-3 py-2 ${
                index < row.shares.length - 1 ? 'border-b border-line/50' : ''
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-caption text-ink">
                  {share.entry?.title ?? 'Покупка'}
                </span>
                <span className="block text-micro text-ink-faint">
                  {share.entry ? dayMonth(share.entry.date) : '—'}
                </span>
              </span>
              <span className="tnum shrink-0 text-caption text-ink">
                {formatMoney(share.amountCents)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <SecondaryButton className="mt-3 w-full" onClick={onRepay}>
        Вернуть весь долг
      </SecondaryButton>
    </li>
  )
}

function FamilyRepaySheet({
  target,
  onClose,
}: {
  target: FamilyDebtRow | null
  onClose: () => void
}) {
  const [saving, setSaving] = useState(false)

  async function pay() {
    if (!target || saving) return
    setSaving(true)
    try {
      const amount = await settleFamilyMember(target.memberId)
      toast.show(amount > 0 ? `Долг закрыт: ${formatMoney(amount)}` : 'Долг уже закрыт')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={target !== null} onClose={onClose} title="Вернуть долг">
      <div className="pb-4">
        <p className="text-body text-ink">
          {target?.person} · <span className="tnum">{formatMoney(target?.outstandingCents ?? 0)}</span>
        </p>
        <p className="mt-1 text-caption leading-[1.45] text-ink-muted">
          Семейный долг закрывается только целиком: после возврата все покупки из списка «За что»
          считаются погашенными.
        </p>
        <button
          type="button"
          disabled={saving}
          onClick={() => void pay()}
          className="mt-4 min-h-[52px] w-full rounded-md bg-accent px-4 text-body font-medium text-accent-ink disabled:opacity-40"
        >
          {saving ? 'Закрываем…' : 'Вернуть весь долг'}
        </button>
      </div>
    </Sheet>
  )
}

function LoanHeading({
  title,
  count,
  totalCents,
}: {
  title: string
  count: number
  totalCents: number
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-1">
      <h2 className="text-caption font-medium text-ink-muted">{title}</h2>
      <p className="text-caption text-ink-muted">
        {count} {plural(count, 'долг', 'долга', 'долгов')} ·{' '}
        <span className="tnum">{formatMoney(totalCents)}</span>
      </p>
    </div>
  )
}

function LoanCard({
  row,
  index,
  onRepay,
}: {
  row: LoanRow
  index: number
  onRepay: (row: LoanRow) => void
}) {
  const reduced = useReducedMotion()
  const { loan, state } = row
  const due = dueInfo(loan, state)
  const repaid = Math.max(0, state.repaidCents)
  const ratio = loan.principalCents > 0 ? Math.min(1, repaid / loan.principalCents) : 0

  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? { duration: 0 }
          : { duration: 0.36, delay: Math.min(index, 5) * 0.04, ease: EASE_ENTER }
      }
      className="rounded-md border border-line bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-title font-semibold leading-6">{loan.person}</h3>
          <p className={`mt-0.5 text-caption leading-[18px] ${toneClass(due.tone)}`}>{due.text}</p>
        </div>
        <p className="tnum shrink-0 whitespace-nowrap text-num-lg leading-[26px] text-debt">
          {formatMoney(state.outstandingCents)}
        </p>
      </div>

      {loan.note ? (
        <p className="mt-1 truncate text-caption leading-[18px] text-ink-faint">{loan.note}</p>
      ) : null}

      <div className="mt-3">
        <ProgressBar
          value={ratio}
          color="var(--c-debt)"
          label={`${loan.person}: возвращено ${Math.round(ratio * 100)}%`}
        />
      </div>
      <p className="mt-1.5 text-caption leading-[18px] text-ink-muted">
        Возвращено <span className="tnum">{formatAmount(repaid)}</span> из{' '}
        <span className="tnum">{formatAmount(loan.principalCents)}</span>{currencySymbol()}</p>

      <SecondaryButton className="mt-3 w-full" onClick={() => onRepay(row)}>
        Вернуть часть
      </SecondaryButton>
    </motion.li>
  )
}

type DueTone = 'danger' | 'warning' | 'muted'

/** Срок и статус: просрочка — текстом и цветом, не только цветом */
function dueInfo(loan: Loan, state: LoanState): { text: string; tone: DueTone } {
  if (state.daysLeft === undefined || !loan.dueDate) {
    return { text: 'Без срока', tone: 'muted' }
  }
  const days = state.daysLeft
  if (days < 0) {
    const late = Math.abs(days)
    return {
      text: `Просрочен на ${late} ${plural(late, 'день', 'дня', 'дней')}`,
      tone: 'danger',
    }
  }
  if (days === 0) return { text: 'Вернуть сегодня', tone: 'warning' }
  if (days <= 3) {
    return {
      text: `Осталось ${days} ${plural(days, 'день', 'дня', 'дней')} · до ${dayMonth(loan.dueDate)}`,
      tone: 'warning',
    }
  }
  return { text: `Вернуть до ${dayMonth(loan.dueDate)}`, tone: 'muted' }
}

function toneClass(tone: DueTone): string {
  if (tone === 'danger') return 'text-danger'
  if (tone === 'warning') return 'text-warning'
  return 'text-ink-muted'
}

/** Ближайший срок сверху, бессрочные — в конце */
function sortRows(rows: LoanRow[]): LoanRow[] {
  return [...rows].sort((a, b) => {
    if (a.loan.dueDate && b.loan.dueDate) {
      if (a.loan.dueDate === b.loan.dueDate) return b.loan.createdAt - a.loan.createdAt
      return a.loan.dueDate < b.loan.dueDate ? -1 : 1
    }
    if (a.loan.dueDate) return -1
    if (b.loan.dueDate) return 1
    return b.loan.createdAt - a.loan.createdAt
  })
}
