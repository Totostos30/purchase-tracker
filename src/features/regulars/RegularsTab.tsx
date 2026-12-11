import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import type { Category, Regular } from '@/db/types'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { formatAmount } from '@/lib/money'
import { Icon } from '@/ui/Icon'
import { INPUT_CLASS, LABEL_CLASS, PrimaryButton, plural } from '@/features/money/parts'
import {
  describeSchedule,
  emptyRegular,
  removeRegular,
  saveRegular,
  toggleRegular,
  type RegularDraft,
} from '@/features/regulars/regulars'
import { syncRegularNotifications } from '@/features/regulars/notifications'
import { currencySymbol } from '@/lib/currency'

interface RegularSheetProps {
  open: boolean
  onClose: () => void
  regular: Regular | null
  categories: Category[]
}

/** Форма регулярного расхода: сумма, категория, «каждый месяц/неделю» */
export function RegularSheet({ open, onClose, regular, categories }: RegularSheetProps) {
  const [draft, setDraft] = useState<RegularDraft>(emptyRegular())
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    setDraft(
      regular
        ? {
            title: regular.title,
            amountCents: regular.amountCents,
            ...(regular.categoryId ? { categoryId: regular.categoryId } : {}),
            period: regular.period,
            dayOfMonth: regular.dayOfMonth ?? 1,
            weekday: regular.weekday ?? 1,
          }
        : emptyRegular(),
    )
  }, [open, regular])

  const expenseCategories = categories.filter((category) => category.kind === 'expense' && category.archived === 0)

  async function submit() {
    if (saving) return
    if (!draft.title.trim()) {
      setError('Как называется расход?')
      return
    }
    if (draft.amountCents <= 0) {
      setError('Укажите сумму')
      return
    }

    setSaving(true)
    try {
      await saveRegular(regular?.id ?? null, draft)
      void syncRegularNotifications(true)
      toast.show(regular ? 'Регулярный расход обновлён' : 'Регулярный расход добавлен')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={regular ? 'Регулярный расход' : 'Новый регулярный расход'}
      footer={
        <PrimaryButton onClick={submit} disabled={saving}>
          {saving ? 'Сохраняем…' : regular ? 'Сохранить' : 'Добавить'}
        </PrimaryButton>
      }
    >
      <div className="pb-2">
        <label className={LABEL_CLASS}>
          Название
          <input
            value={draft.title}
            onChange={(event) => {
              setDraft({ ...draft, title: event.target.value })
              setError(null)
            }}
            placeholder="Подписка, квартплата, проездной…"
            className={INPUT_CLASS}
          />
        </label>

        <label className={`${LABEL_CLASS} mt-3`}>
          Сумма, {currencySymbol()}
          <input
            value={(draft.amountCents / 100).toString()}
            onChange={(event) => {
              const rubles = Number(event.target.value.replace(',', '.').replace(/[^\d.]/g, ''))
              setDraft({ ...draft, amountCents: Math.round((Number.isFinite(rubles) ? rubles : 0) * 100) })
              setError(null)
            }}
            inputMode="decimal"
            placeholder="299"
            className={INPUT_CLASS}
          />
        </label>

        <div className="mt-3">
          <span className={LABEL_CLASS}>Как часто</span>
          <div className="mt-1.5 flex gap-1 rounded-full bg-surface-2 p-1">
            {(['month', 'week'] as const).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setDraft({ ...draft, period })}
                className={`min-h-11 flex-1 rounded-full text-small ${
                  draft.period === period ? 'bg-surface font-medium text-ink' : 'text-ink-muted'
                }`}
              >
                {period === 'month' ? 'Каждый месяц' : 'Каждую неделю'}
              </button>
            ))}
          </div>
        </div>

        {draft.period === 'month' ? (
          <label className={`${LABEL_CLASS} mt-3`}>
            День месяца
            <input
              value={draft.dayOfMonth}
              onChange={(event) =>
                setDraft({ ...draft, dayOfMonth: Math.min(28, Math.max(1, Number(event.target.value) || 1)) })
              }
              inputMode="numeric"
              className={INPUT_CLASS}
            />
          </label>
        ) : (
          <div className="mt-3">
            <span className={LABEL_CLASS}>День недели</span>
            <div className="no-scrollbar mt-1.5 flex gap-1 overflow-x-auto">
              {['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'].map((label, index) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setDraft({ ...draft, weekday: index })}
                  className={`min-h-11 min-w-11 rounded-full px-3 text-small ${
                    draft.weekday === index ? 'bg-ink text-ink-inverse' : 'bg-surface-2 text-ink-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-3">
          <span className={LABEL_CLASS}>Категория</span>
          <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setDraft({ ...draft, categoryId: undefined })}
              className={`min-h-11 shrink-0 rounded-full border px-3.5 text-caption ${
                !draft.categoryId ? 'border-ink bg-ink text-ink-inverse' : 'border-line bg-surface text-ink-muted'
              }`}
            >
              Без категории
            </button>
            {expenseCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setDraft({ ...draft, categoryId: category.id })}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-caption ${
                  draft.categoryId === category.id
                    ? 'border-ink bg-ink text-ink-inverse'
                    : 'border-line bg-surface text-ink-muted'
                }`}
              >
                <Icon name={category.icon as never} size={14} />
                {category.name}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded-sm bg-surface-2 px-3 py-2 text-caption leading-[1.45] text-danger pt-fade-in">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}

interface RegularsTabProps {
  categories: Category[]
}

/** Вкладка «Регулярные»: список подписок и платежей с включением и правкой */
export function RegularsTab({ categories }: RegularsTabProps) {
  const regulars = useLiveQuery(() => db.regulars.orderBy('createdAt').toArray(), [], [] as Regular[])
  const [editing, setEditing] = useState<Regular | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const active = regulars.filter((regular) => regular.active)
  const monthly = active
    .filter((regular) => regular.period === 'month')
    .reduce((sum, regular) => sum + regular.amountCents, 0)
  const weekly = active
    .filter((regular) => regular.period === 'week')
    .reduce((sum, regular) => sum + regular.amountCents, 0)

  return (
    <div className="pt-2">
      <div className="mt-2">
        <p className="text-caption text-ink-muted">Регулярные в месяц</p>
        <p className="tnum mt-2 text-[clamp(30px,8.5vw,34px)] leading-[1.12] tracking-[-0.02em] text-ink">
          {formatAmount(monthly + weekly * 4)} {currencySymbol()}
        </p>
        <p className="mt-1 text-caption leading-[18px] text-ink-muted">
          {active.length
            ? `${active.length} ${plural(active.length, 'платёж', 'платежа', 'платежей')} · ${formatAmount(monthly)} ${currencySymbol()} в месяц`
            : 'Добавьте первый — и он появится в истории в день списания'}
          {active.length && weekly ? ` + ${formatAmount(weekly)} ${currencySymbol()} в неделю` : ''}
        </p>
      </div>

      <div className="mt-4">
        <PrimaryButton
          onClick={() => {
            setEditing(null)
            setSheetOpen(true)
          }}
        >
          <Icon name="plus" size={20} />
          Добавить регулярный
        </PrimaryButton>
      </div>

      {regulars.length === 0 ? (
        <p className="mt-6 rounded-md bg-surface px-4 py-6 text-center text-small leading-[1.5] text-ink-muted">
          Пока нет регулярных расходов. Добавьте подписку — приложение само запишет её в день списания.
        </p>
      ) : (
        <ul className="mt-4 overflow-hidden rounded-md bg-surface">
          {regulars.map((regular) => (
            <li key={regular.id} className="border-b border-line/60 last:border-0">
              <div className="flex items-center gap-3 px-3.5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(regular)
                    setSheetOpen(true)
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className={`block truncate text-body ${regular.active ? 'text-ink' : 'text-ink-faint'}`}>
                    {regular.title}
                  </span>
                  <span className="mt-0.5 block text-caption text-ink-muted">
                    {describeSchedule(regular)} · {formatAmount(regular.amountCents)} {currencySymbol()}
                  </span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(regular.active)}
                  aria-label={`Включить ${regular.title}`}
                  onClick={() => {
                    void toggleRegular(regular.id).then(() => syncRegularNotifications(true))
                  }}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    regular.active ? 'bg-accent' : 'bg-surface-2'
                  }`}
                >
                  <span
                    className="absolute top-1 size-5 rounded-full bg-surface shadow-sm transition-[left] duration-150"
                    style={{ left: regular.active ? 24 : 4 }}
                  />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && sheetOpen && (
        <button
          type="button"
          onClick={() => {
            void removeRegular(editing.id).then(() => syncRegularNotifications(true))
            setSheetOpen(false)
            toast.show('Регулярный расход удалён')
          }}
          className="mt-3 min-h-11 w-full rounded-full text-small text-danger"
        >
          Удалить «{editing.title}»
        </button>
      )}

      <RegularSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false)
          setEditing(null)
        }}
        regular={editing}
        categories={categories}
      />
    </div>
  )
}
