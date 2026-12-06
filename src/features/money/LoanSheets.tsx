import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { addEntry, createLoan, updateLoan } from '@/db/repo'
import type { Loan, LoanDirection } from '@/db/types'
import {
  AmountField,
  Chip,
  ErrorText,
  INPUT_CLASS,
  LABEL_CLASS,
  PrimaryButton,
  SecondaryButton,
  SPRING_UI,
} from '@/features/money/parts'
import { todayISO } from '@/lib/date'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

const DIRECTIONS: readonly { id: LoanDirection; label: string }[] = [
  { id: 'given', label: 'Мне должны' },
  { id: 'taken', label: 'Я должен' },
]

/* ------------------------------- Новый долг ----------------------------- */

export function LoanCreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const reduced = useReducedMotion()
  const [direction, setDirection] = useState<LoanDirection>('given')
  const [person, setPerson] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const today = todayISO()

  useEffect(() => {
    if (!open) return
    setDirection('given')
    setPerson('')
    setAmount('')
    setDueDate('')
    setNote('')
    setError(null)
    setSaving(false)
  }, [open])

  async function save() {
    if (saving) return

    const name = person.trim()
    if (!name) {
      setError('Введите имя — по нему долг будет в списке')
      return
    }
    const cents = parseMoneyInput(amount)
    if (cents === null || cents <= 0) {
      setError('Введите сумму больше нуля')
      return
    }
    if (dueDate && dueDate < today) {
      setError('Срок не может быть в прошлом')
      return
    }

    setSaving(true)
    try {
      await createLoan({
        person: name,
        direction,
        principalCents: cents,
        ...(dueDate ? { dueDate } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      toast.show('Долг добавлен')
      onClose()
    } catch {
      setError('Не удалось сохранить. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Новый долг">
      <div className="pb-2">
        <div role="group" aria-label="Направление долга" className="flex gap-1 rounded-[var(--r-sm)] bg-surface-2 p-1">
          {DIRECTIONS.map((option) => {
            const active = direction === option.id
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setDirection(option.id)}
                aria-pressed={active}
                className="relative flex min-h-11 flex-1 items-center justify-center rounded-[calc(var(--r-sm)-2px)] px-2 text-[14px]"
              >
                {active && (
                  <motion.span
                    layoutId="loan-direction"
                    className="absolute inset-0 rounded-[calc(var(--r-sm)-2px)] bg-surface"
                    transition={reduced ? { duration: 0 } : SPRING_UI}
                  />
                )}
                <span className={`relative ${active ? 'font-medium text-ink' : 'text-ink-muted'}`}>
                  {option.label}
                </span>
              </button>
            )
          })}
        </div>

        <label className="mt-4 block">
          <span className={LABEL_CLASS}>{direction === 'given' ? 'Кто должен вам' : 'У кого заняли'}</span>
          <input
            value={person}
            onChange={(event) => {
              setPerson(event.target.value.slice(0, 32))
              setError(null)
            }}
            maxLength={32}
            placeholder="Имя"
            enterKeyHint="next"
            className={INPUT_CLASS}
          />
        </label>

        <div className="mt-4">
          <span className={LABEL_CLASS}>Сумма</span>
          <AmountField
            value={amount}
            onChange={(next) => {
              setAmount(next)
              setError(null)
            }}
            invalid={Boolean(error)}
          />
        </div>

        <div className="mt-4">
          <span className={LABEL_CLASS}>Вернуть до</span>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Chip active={dueDate === ''} onClick={() => setDueDate('')}>
              Без срока
            </Chip>
            <input
              type="date"
              value={dueDate}
              min={today}
              onChange={(event) => {
                setDueDate(event.target.value)
                setError(null)
              }}
              aria-label="Срок возврата"
              className="min-h-11 flex-1 rounded-[var(--r-sm)] border border-line bg-surface px-3 text-[16px] outline-none focus:border-accent"
            />
          </div>
        </div>

        <label className="mt-4 block">
          <span className={LABEL_CLASS}>Заметка</span>
          <input
            value={note}
            onChange={(event) => setNote(event.target.value.slice(0, 60))}
            placeholder="Необязательно"
            enterKeyHint="done"
            className={INPUT_CLASS}
          />
        </label>

        {error ? <ErrorText>{error}</ErrorText> : null}

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            Добавить долг
          </PrimaryButton>
          <SecondaryButton onClick={onClose}>Отмена</SecondaryButton>
        </div>
      </div>
    </Sheet>
  )
}

/* ---------------------------- Частичный возврат ------------------------- */

export interface LoanRepayTarget {
  loan: Loan
  /** остаток на момент открытия шита */
  outstanding: number
}

export function LoanRepaySheet({
  open,
  onClose,
  target,
}: {
  open: boolean
  onClose: () => void
  target: LoanRepayTarget | null
}) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const loan = target?.loan
  const outstanding = target?.outstanding ?? 0

  useEffect(() => {
    if (!open || !target) return
    setAmount(formatAmount(target.outstanding))
    setError(null)
    setSaving(false)
  }, [open, target])

  async function save() {
    if (saving || !loan) return

    const cents = parseMoneyInput(amount)
    if (cents === null || cents <= 0) {
      setError('Введите сумму больше нуля')
      return
    }
    if (cents > outstanding) {
      setError(`Остаток ${formatMoney(outstanding)} — вернуть больше не получится`)
      return
    }

    setSaving(true)
    try {
      await addEntry({
        kind: loan.direction === 'given' ? 'loan_out_back' : 'loan_in_repaid',
        amountCents: cents,
        date: todayISO(),
        loanId: loan.id,
        note: loan.person,
      })
      if (cents >= outstanding) {
        await updateLoan(loan.id, { status: 'closed' })
        toast.show('Долг закрыт')
      } else {
        toast.show('Возврат записан')
      }
      onClose()
    } catch {
      setError('Не удалось сохранить. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Вернуть часть">
      <div className="pb-2">
        {loan ? (
          <p className="text-[13px] leading-[18px] text-ink-muted">
            {loan.person} · остаток {formatMoney(outstanding)}
          </p>
        ) : null}

        <AmountField
          value={amount}
          onChange={(next) => {
            setAmount(next)
            setError(null)
          }}
          autoFocus
          invalid={Boolean(error)}
        />
        {error ? <ErrorText>{error}</ErrorText> : null}

        {outstanding > 0 ? (
          <div className="mt-3">
            <Chip onClick={() => setAmount(formatAmount(outstanding))}>Весь остаток</Chip>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            Записать возврат
          </PrimaryButton>
          <SecondaryButton onClick={onClose}>Отмена</SecondaryButton>
        </div>
      </div>
    </Sheet>
  )
}
