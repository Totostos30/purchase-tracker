import { useEffect, useState } from 'react'
import { db } from '@/db/db'
import { addEntry, deleteEntry, updateEntry } from '@/db/repo'
import type { Category, Entry } from '@/db/types'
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
import { Icon, type IconName } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { tapHaptic } from '@/lib/haptics'

export interface IncomeDraft {
  amountCents?: number
  categoryId?: string
  title?: string
}

interface IncomeSheetProps {
  open: boolean
  onClose: () => void
  /** только активные категории доходов */
  categories: Category[]
  /** шаблон «Повторить»: сумма, категория и источник подставляются сразу */
  draft: IncomeDraft | null
  /** существующий доход — форма работает в режиме правки */
  entry?: Entry | null
}

/** Частые источники дохода: подставляем в название, чтобы список читался как выписка */
const INCOME_SUGGESTIONS = ['Стипендия', 'От мамы', 'От папы', 'Подработка', 'Перевод']

export function IncomeSheet({ open, onClose, categories, draft, entry = null }: IncomeSheetProps) {
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [date, setDate] = useState<string>(todayISO())
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const today = todayISO()
  const yesterday = addDays(today, -1)
  const isEdit = entry !== null

  // Каждое открытие шита — чистая форма, шаблон или текущие значения дохода
  useEffect(() => {
    if (!open) return
    if (entry) {
      setAmount(formatAmount(entry.amountCents))
      setCategoryId(entry.categoryId ?? null)
      setDate(entry.date > todayISO() ? todayISO() : entry.date)
      setTitle(entry.title ?? '')
    } else {
      setAmount(draft?.amountCents ? formatAmount(draft.amountCents) : '')
      setCategoryId(draft?.categoryId ?? null)
      setDate(todayISO())
      setTitle(draft?.title ?? '')
    }
    setError(null)
    setSaving(false)
  }, [open, draft, entry])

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
      if (entry) {
        await updateEntry(entry.id, {
          amountCents: cents,
          date,
          title: title.trim(),
          ...(categoryId ? { categoryId } : {}),
        })
        toast.show('Доход обновлён')
      } else {
        await addEntry({
          kind: 'income',
          amountCents: cents,
          date,
          ...(categoryId ? { categoryId } : {}),
          ...(title.trim() ? { title: title.trim() } : {}),
        })
        toast.show('Доход добавлен')
      }
      tapHaptic('medium')
      onClose()
    } catch {
      setError('Не удалось сохранить. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!entry) return
    const snapshot = { ...entry }
    setSaving(true)
    try {
      await deleteEntry(entry.id)
      tapHaptic('medium')
      onClose()
      toast.show('Доход удалён', {
        label: 'Вернуть',
        onClick: () => {
          void db.entries.add(snapshot)
        },
      })
    } catch {
      setError('Не удалось удалить. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={isEdit ? 'Доход' : 'Новый доход'}>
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
                  <Icon name={(category.icon ?? 'tag') as IconName} size={16} />
                  {category.name}
                </Chip>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-caption text-ink-faint">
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
              className="min-h-11 flex-1 rounded-sm border border-line-input bg-surface px-3 text-body outline-none focus:border-accent"
            />
          </div>
          {date !== today && date !== yesterday ? (
            <p className="mt-1.5 text-caption text-ink-faint">{dayMonth(date)}</p>
          ) : null}
        </div>

        <div className="mt-4">
          <label className="block">
            <span className={LABEL_CLASS}>Название</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value.slice(0, 40))}
              placeholder="Стипендия, от мамы, подработка"
              enterKeyHint="next"
              className={INPUT_CLASS}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {INCOME_SUGGESTIONS.map((suggestion) => (
              <Chip
                key={suggestion}
                active={title === suggestion}
                onClick={() => setTitle((prev) => (prev === suggestion ? '' : suggestion))}
              >
                {suggestion}
              </Chip>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            {isEdit ? 'Сохранить доход' : 'Добавить доход'}
          </PrimaryButton>
          <SecondaryButton onClick={onClose}>Отмена</SecondaryButton>
        </div>

        {isEdit && (
          <button
            type="button"
            onClick={remove}
            disabled={saving}
            className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-md text-small text-danger active:bg-surface-2 disabled:opacity-50"
          >
            <Icon name="trash" size={16} />
            Удалить доход
          </button>
        )}
      </div>
    </Sheet>
  )
}
