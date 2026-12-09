import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import type { Entry, Loan } from '@/db/types'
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

interface LoanRow {
  loan: Loan
  state: LoanState
}

export function DebtsTab() {
  const today = todayISO()
  const [createOpen, setCreateOpen] = useState(false)
  const [repay, setRepay] = useState<LoanRepayTarget | null>(null)
  const [repayOpen, setRepayOpen] = useState(false)

  const loans = useLiveQuery(() => db.loans.toArray(), [])
  const payments = useLiveQuery(
    () => db.entries.toCollection().filter((entry) => Boolean(entry.loanId)).toArray(),
    [],
  )

  /** Долг считается открытым, пока есть остаток — статус в базе лишь кэш */
  const rows = useMemo<LoanRow[]>(() => {
    const list: LoanRow[] = []
    const entries: Entry[] = payments ?? []
    for (const loan of loans ?? []) {
      const state = loanState(loan, entries, today)
      if (state.outstandingCents <= 0) continue
      list.push({ loan, state })
    }
    return list
  }, [loans, payments, today])

  const given = useMemo(
    () => sortRows(rows.filter((row) => row.loan.direction === 'given')),
    [rows],
  )
  const taken = useMemo(
    () => sortRows(rows.filter((row) => row.loan.direction === 'taken')),
    [rows],
  )

  const givenTotal = given.reduce((sum, row) => sum + row.state.outstandingCents, 0)
  const takenTotal = taken.reduce((sum, row) => sum + row.state.outstandingCents, 0)

  function openRepay(row: LoanRow) {
    setRepay({ loan: row.loan, outstanding: row.state.outstandingCents })
    setRepayOpen(true)
  }

  const loaded = loans !== undefined && payments !== undefined
  const empty = loaded && given.length === 0 && taken.length === 0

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
              <Icon name="plus" size={18} />
              Добавить долг
            </PrimaryButton>
          </div>

          {given.length > 0 && (
            <section className="mt-5" aria-label="Мне должны">
              <LoanHeading title="Мне должны" count={given.length} totalCents={givenTotal} />
              <ul className="mt-2 space-y-3">
                {given.map((row, index) => (
                  <LoanCard key={row.loan.id} row={row} index={index} onRepay={openRepay} />
                ))}
              </ul>
            </section>
          )}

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
        </>
      )}

      <LoanCreateSheet open={createOpen} onClose={() => setCreateOpen(false)} />
      <LoanRepaySheet
        open={repayOpen}
        onClose={() => setRepayOpen(false)}
        target={repay}
      />
    </div>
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
      <h2 className="text-[13px] font-medium text-ink-muted">{title}</h2>
      <p className="text-[13px] text-ink-muted">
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
      className="rounded-[var(--r-md)] border border-line bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[17px] font-semibold leading-6">{loan.person}</h3>
          <p className={`mt-0.5 text-[13px] leading-[18px] ${toneClass(due.tone)}`}>{due.text}</p>
        </div>
        <p className="tnum shrink-0 whitespace-nowrap text-[20px] leading-[26px] text-debt">
          {formatMoney(state.outstandingCents)}
        </p>
      </div>

      {loan.note ? (
        <p className="mt-1 truncate text-[13px] leading-[18px] text-ink-faint">{loan.note}</p>
      ) : null}

      <div className="mt-3">
        <ProgressBar
          value={ratio}
          color="var(--c-debt)"
          label={`${loan.person}: возвращено ${Math.round(ratio * 100)}%`}
        />
      </div>
      <p className="mt-1.5 text-[13px] leading-[18px] text-ink-muted">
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
