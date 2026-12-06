import { useEffect, useState } from 'react'
import { addEntry } from '@/db/repo'
import type { Category } from '@/db/types'
import {
  AmountField,
  Chip,
  ErrorText,
  INPUT_CLASS,
  LABEL_CLASS,
  PrimaryButton,
  SecondaryButton,
} from '@/features/money/parts'
import { addDays, dayMonth, todayISO } from '@/lib/date'
import { formatAmount, parseMoneyInput } from '@/lib/money'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

export interface IncomeDraft {
  amountCents?: number
  categoryId?: string
  place?: string
}

interface IncomeSheetProps {
  open: boolean
  onClose: () => void
  /** только активные категории доходов */
  categories: Category[]
  /** шаблон «Повторить»: сумма, категория и источник подставляются сразу */
  draft: IncomeDraft | null
}

/** Частые источники дохода: пишем в place, чтобы список читался как выписка */
const PLACE_SUGGESTIONS = ['Стипендия', 'От мамы', 'От папы', 'Подработка', 'Перевод']

export function IncomeSheet({ open, onClose, categories, draft }: IncomeSheetProps) {
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [date, setDate] = useState<string>(todayISO())
  const [place, setPlace] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const today = todayISO()
  const yesterday = addDays(today, -1)

  // Каждое открытие шита — чистая форма (или шаблон)
  useEffect(() => {
    if (!open) return
    setAmount(draft?.amountCents ? formatAmount(draft.amountCents) : '')
    setCategoryId(draft?.categoryId ?? null)
    setDate(todayISO())
    setPlace(draft?.place ?? '')
    setNote('')
    setError(null)
    setSaving(false)
  }, [open, draft])

  async function save() {
    if (saving) return

    const cents = parseMoneyInput(amount)
    if (cents === null || cents <= 0) {
      setError('Введите сумму больше нуля')
      return
    }
    if (date > today) {
      setError('Дата не может быть в будущем')
      return
    }

    setSaving(true)
    try {
      await addEntry({
        kind: 'income',
        amountCents: cents,
        date,
        ...(categoryId ? { categoryId } : {}),
        ...(place.trim() ? { place: place.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      toast.show('Доход добавлен')
      onClose()
    } catch {
      setError('Не удалось сохранить. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Новый доход">
      <div className="pb-2">
        <AmountField
          value={amount}
          onChange={(next) => {
            setAmount(next)
            setError(null)
          }}
          autoFocus
          invalid={Boolean(error)}
          describedBy={error ? 'income-error' : undefined}
        />
        {error ? <ErrorText id="income-error">{error}</ErrorText> : null}

        <div className="mt-4">
          <span className={LABEL_CLASS}>Категория</span>
          {categories.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-2">
              {categories.map((category) => (
                <Chip
                  key={category.id}
                  active={categoryId === category.id}
                  onClick={() =>
                    setCategoryId((prev) => (prev === category.id ? null : category.id))
                  }
                >
                  <span aria-hidden>{category.emoji}</span>
                  {category.name}
                </Chip>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-[13px] text-ink-faint">
              Категории доходов появятся после первого запуска.
            </p>
          )}
        </div>

        <div className="mt-4">
          <span className={LABEL_CLASS}>Когда</span>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Chip active={date === today} onClick={() => setDate(today)}>
              Сегодня
            </Chip>
            <Chip active={date === yesterday} onClick={() => setDate(yesterday)}>
              Вчера
            </Chip>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(event) => {
                setDate(event.target.value || today)
                setError(null)
              }}
              aria-label="Другая дата"
              className="min-h-11 flex-1 rounded-[var(--r-sm)] border border-line bg-surface px-3 text-[16px] outline-none focus:border-accent"
            />
          </div>
          {date !== today && date !== yesterday ? (
            <p className="mt-1.5 text-[13px] text-ink-faint">{dayMonth(date)}</p>
          ) : null}
        </div>

        <div className="mt-4">
          <label className="block">
            <span className={LABEL_CLASS}>Источник</span>
            <input
              value={place}
              onChange={(event) => setPlace(event.target.value.slice(0, 40))}
              placeholder="Откуда пришли деньги"
              enterKeyHint="next"
              className={INPUT_CLASS}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {PLACE_SUGGESTIONS.map((suggestion) => (
              <Chip
                key={suggestion}
                active={place === suggestion}
                onClick={() => setPlace((prev) => (prev === suggestion ? '' : suggestion))}
              >
                {suggestion}
              </Chip>
            ))}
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

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            Добавить доход
          </PrimaryButton>
          <SecondaryButton onClick={onClose}>Отмена</SecondaryButton>
        </div>
      </div>
    </Sheet>
  )
}
