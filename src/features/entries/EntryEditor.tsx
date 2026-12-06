import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { addEntry, deleteEntry, updateEntry } from '@/db/repo'
import { useEditorStore } from '@/features/entries/editorStore'
import { receiptFlow } from '@/features/receipts/receiptStore'
import { addDays, todayISO } from '@/lib/date'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

/** Ввод суммы обычной клавиатурой телефона: «1 234,56» */
function formatAmountTyping(value: string): string {
  if (!value) return ''
  return value.replace('.', ',')
}

/**
 * Ручное добавление покупки: сумма, название, категория, дата.
 * Клавиатура — системная (inputMode="decimal"), без собственных кнопок.
 */
export function EntryEditor() {
  const open = useEditorStore((s) => s.open)
  const entry = useEditorStore((s) => s.entry)
  const close = useEditorStore((s) => s.close)
  const reduced = useReducedMotion()

  const categories = useLiveQuery(
    () => db.categories.where('kind').equals('expense').toArray(),
    [],
    [],
  )

  const quickPicks = useLiveQuery(async () => {
    const list = await db.entries.where('kind').equals('expense').reverse().sortBy('createdAt')
    const seen = new Set<string>()
    const result: { title: string; amountCents: number; categoryId?: string }[] = []
    for (const e of list) {
      const name = e.title ?? e.place ?? ''
      if (!name) continue
      const key = `${name}|${e.amountCents}`
      if (seen.has(key)) continue
      seen.add(key)
      const item: { title: string; amountCents: number; categoryId?: string } = {
        title: name,
        amountCents: e.amountCents,
      }
      if (e.categoryId) item.categoryId = e.categoryId
      result.push(item)
      if (result.length >= 2) break
    }
    return result
  }, [], [])

  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<string>('exp-other')
  const [date, setDate] = useState(todayISO())
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const amountRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setAmount(entry ? String(entry.amountCents / 100).replace('.', ',') : '')
    setCategoryId(entry?.categoryId ?? 'exp-other')
    setDate(entry?.date ?? todayISO())
    setTitle(entry?.title ?? entry?.place ?? '')
    setSaving(false)
    // сразу вводим сумму — это первое, что нужно
    setTimeout(() => amountRef.current?.focus(), 250)
  }, [open, entry])

  const cents = parseMoneyInput(amount)
  const valid = cents !== null && cents > 0
  const isEdit = entry !== null

  const sortedCategories = useMemo(
    () => categories.filter((c) => c.archived === 0).sort((a, b) => a.sort - b.sort),
    [categories],
  )

  async function save() {
    if (!valid || saving || savingRef.current) return
    if (entry && entry.kind !== 'expense') {
      toast.show('Эту операцию нельзя изменить как покупку')
      close()
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      const safeDate = date > todayISO() ? todayISO() : date
      if (safeDate !== date) toast.show('Дата в будущем — поставили сегодняшнюю')
      const name = title.trim()
      const id = entry?.id
      if (id) {
        await updateEntry(id, {
          amountCents: cents,
          categoryId,
          date: safeDate,
          title: name,
        })
        toast.show('Покупка обновлена')
      } else {
        const newId = await addEntry({
          kind: 'expense',
          amountCents: cents,
          categoryId,
          date: safeDate,
          ...(name ? { title: name } : {}),
          source: 'manual',
        })
        toast.show('Покупка добавлена', {
          label: 'Отменить',
          onClick: () => {
            void deleteEntry(newId)
          },
        })
      }
      close()
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function remove() {
    if (!entry) return
    const snapshot = { ...entry }
    await deleteEntry(entry.id)
    close()
    toast.show('Покупка удалена', {
      label: 'Вернуть',
      onClick: () => {
        void db.entries.add(snapshot)
      },
    })
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      size="full"
      title={isEdit ? 'Покупка' : 'Новая покупка'}
      footer={
        <div className="pb-1">
          <button
            type="button"
            onClick={save}
            disabled={!valid || saving}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            {isEdit ? 'Сохранить' : 'Добавить'}
            {valid && <span className="tnum opacity-90">{formatMoney(cents)}</span>}
          </button>
        </div>
      }
    >
      {/* Сумма — обычная клавиатура телефона */}
      <div>
        <label className="block">
          <span className="text-[13px] text-ink-muted">Сумма</span>
          <div className="mt-1 flex items-center gap-2 rounded-[var(--r-sm)] border border-line bg-base px-3 focus-within:border-accent">
            <input
              ref={amountRef}
              value={formatAmountTyping(amount)}
              onChange={(e) => setAmount(e.target.value.slice(0, 12))}
              inputMode="decimal"
              placeholder="0"
              aria-label="Сумма покупки"
              className="tnum min-h-[56px] w-full bg-transparent text-[30px] outline-none placeholder:text-ink-faint"
            />
            <span className="text-[22px] text-ink-faint" aria-hidden>
              ₽
            </span>
          </div>
        </label>
      </div>

      {/* Название покупки */}
      <div className="mt-3">
        <label className="block">
          <span className="text-[13px] text-ink-muted">Название покупки</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 60))}
            placeholder="Молоко, обед, метро…"
            enterKeyHint="next"
            className="mt-1 min-h-[48px] w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
          />
        </label>
      </div>

      {/* Быстрые повторы */}
      {quickPicks.length > 0 && !isEdit && (
        <div className="no-scrollbar -mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
          {quickPicks.map((pick) => (
            <button
              key={`${pick.title}-${pick.amountCents}`}
              type="button"
              onClick={() => {
                setAmount(String(pick.amountCents / 100).replace('.', ','))
                setTitle(pick.title)
                if (pick.categoryId) setCategoryId(pick.categoryId)
              }}
              className="min-h-11 shrink-0 rounded-full bg-surface-2 px-3 text-[13px] text-ink-muted active:opacity-70"
            >
              {pick.title} · {formatAmount(pick.amountCents)} ₽
            </button>
          ))}
        </div>
      )}

      {/* Быстрый вход в распознавание чека */}
      {!isEdit && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => {
              close()
              receiptFlow.open()
            }}
            className="flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-3.5 text-[14px] text-ink-muted active:opacity-80"
          >
            <span aria-hidden>📷</span>
            Скан чека
          </button>
        </div>
      )}

      {/* Категория */}
      <div className="mt-3">
        <p className="text-[13px] text-ink-muted">Категория</p>
        <div className="no-scrollbar -mx-1 mt-1.5 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {sortedCategories.map((c) => {
            const active = categoryId === c.id
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                aria-pressed={active}
                className={`relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors ${
                  active ? 'border-transparent text-accent-ink' : 'border-line text-ink-muted'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="entry-category-pill"
                    className="absolute inset-0 rounded-full bg-accent"
                    transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative" aria-hidden>
                  {c.emoji}
                </span>
                <span className="relative">{c.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Дата */}
      <div className="mt-3">
        <p className="text-[13px] text-ink-muted">Дата</p>
        <div className="mt-1.5 flex gap-1.5">
          {[
            { label: 'Сегодня', value: todayISO() },
            { label: 'Вчера', value: addDays(todayISO(), -1) },
          ].map((d) => (
            <button
              key={d.label}
              type="button"
              onClick={() => setDate(d.value)}
              className={`min-h-11 rounded-full px-3.5 text-[13px] ${
                date === d.value ? 'bg-surface-2 font-medium text-ink' : 'text-ink-muted'
              }`}
            >
              {d.label}
            </button>
          ))}
          <label
            className={`flex min-h-11 items-center rounded-full px-3 text-[13px] ${
              date !== todayISO() && date !== addDays(todayISO(), -1)
                ? 'bg-surface-2 font-medium text-ink'
                : 'text-ink-muted'
            }`}
          >
            <input
              type="date"
              value={date}
              max={todayISO()}
              onChange={(e) => setDate(e.target.value || todayISO())}
              className="w-[124px] bg-transparent text-[13px] outline-none"
              aria-label="Другая дата"
            />
          </label>
        </div>
      </div>

      {isEdit && (
        <button
          type="button"
          onClick={remove}
          className="mb-3 mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--r-md)] text-[14px] text-danger active:bg-surface-2"
        >
          <Icon name="trash" size={17} />
          Удалить покупку
        </button>
      )}
    </Sheet>
  )
}
