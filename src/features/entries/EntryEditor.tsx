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

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', ','] as const

/** '1234,5' → '1 234,5' для показа на «табло» */
function formatAmountTyping(value: string): string {
  if (!value) return '0'
  const [int, dec] = value.split(',')
  const formatted = Number(int || '0').toLocaleString('ru-RU')
  return dec === undefined ? formatted : `${formatted},${dec}`
}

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

  const recentPlaces = useLiveQuery(async () => {
    const list = await db.entries.orderBy('createdAt').reverse().limit(120).toArray()
    const seen = new Map<string, number>()
    for (const e of list) {
      if (!e.place || e.place.length > 24) continue
      seen.set(e.place, (seen.get(e.place) ?? 0) + 1)
    }
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p]) => p)
  }, [], [] as string[])

  const lastExpenses = useLiveQuery(async () => {
    const list = await db.entries.where('kind').equals('expense').reverse().sortBy('createdAt')
    const seen = new Set<string>()
    const result: { place: string; amountCents: number; categoryId?: string }[] = []
    for (const e of list) {
      const key = `${e.place ?? ''}|${e.amountCents}`
      if (seen.has(key)) continue
      seen.add(key)
      const item: { place: string; amountCents: number; categoryId?: string } = {
        place: e.place ?? '',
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
  const [place, setPlace] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  /** Синхронная защита от двойного сохранения (Enter + тап, автоповтор) */
  const savingRef = useRef(false)

  // Свежие значения при каждом открытии шита
  useEffect(() => {
    if (!open) return
    setAmount(entry ? String(entry.amountCents / 100).replace('.', ',') : '')
    setCategoryId(entry?.categoryId ?? 'exp-other')
    setDate(entry?.date ?? todayISO())
    setPlace(entry?.place ?? '')
    setNote(entry?.note ?? '')
    setSaving(false)
  }, [open, entry])

  const cents = parseMoneyInput(amount)
  const valid = cents !== null && cents > 0
  const isEdit = entry !== null

  const sortedCategories = useMemo(
    () => categories.filter((c) => c.archived === 0).sort((a, b) => a.sort - b.sort),
    [categories],
  )

  function press(key: string) {
    setAmount((prev) => {
      if (key === ',') return prev.includes(',') ? prev : `${prev || '0'},`
      if (key === 'back') return prev.slice(0, -1)
      const [int = '', dec] = prev.split(',')
      if (dec !== undefined) return dec.length >= 2 ? prev : prev + key
      if (key === '00' || key === '0') {
        if (!prev || prev === '0') return prev
        if (key === '00') return int.length >= 8 ? prev : prev + '00'
        return prev + '0'
      }
      if (int === '0') return key
      if (int.length >= 9) return prev
      return prev + key
    })
  }

  // Физическая клавиатура: удобно проверять на компьютере и на планшете.
  // В полях ввода клавиатуру не перехватываем — иначе текст заметки уходит в сумму.
  useEffect(() => {
    if (!open) return
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null
      if (!el) return false
      const tag = el.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key >= '0' && e.key <= '9') {
        press(e.key)
        e.preventDefault()
      } else if (e.key === ',' || e.key === '.') {
        press(',')
        e.preventDefault()
      } else if (e.key === 'Backspace') {
        press('back')
        e.preventDefault()
      } else if (e.key === 'Enter') {
        void save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, amount, categoryId, date, place, note])

  async function save() {
    if (!valid || saving || savingRef.current) return
    // Чужие записи (доход, копилка, долг) этой формой не редактируем:
    // иначе расходная категория попадёт в доход и сломает отчёты.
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
      const id = entry?.id
      if (id) {
        await updateEntry(id, {
          amountCents: cents,
          categoryId,
          date: safeDate,
          ...(place ? { place } : {}),
          ...(note ? { note } : {}),
        })
        toast.show('Покупка обновлена')
      } else {
        const newId = await addEntry({
          kind: 'expense',
          amountCents: cents,
          categoryId,
          date: safeDate,
          ...(place ? { place } : {}),
          ...(note ? { note } : {}),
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

  const quickPicks = useMemo(() => {
    const items: { label: string; run: () => void }[] = []
    for (const t of lastExpenses) {
      items.push({
        label: `${t.place || 'Покупка'} · ${formatAmount(t.amountCents)} ₽`,
        run: () => {
          setAmount(String(t.amountCents / 100).replace('.', ','))
          if (t.categoryId) setCategoryId(t.categoryId)
          if (t.place) setPlace(t.place)
        },
      })
    }
    return items
  }, [lastExpenses])

  return (
    <Sheet
      open={open}
      onClose={close}
      size="full"
      title={isEdit ? 'Покупка' : 'Новая покупка'}
      footer={
        <div>
          <div className="grid grid-cols-3 gap-1.5">
            {KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => press(key)}
                aria-label={key === ',' ? 'Запятая' : key}
                className="tnum h-[46px] rounded-[var(--r-md)] bg-base text-[20px] leading-none text-ink active:bg-surface-2"
              >
                {key}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={save}
            disabled={!valid || saving}
            className="mt-2 flex h-[52px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            {isEdit ? 'Сохранить' : 'Добавить'}
            {valid && <span className="tnum text-[16px] opacity-90">{formatMoney(cents)}</span>}
          </button>
        </div>
      }
    >
      {/* Табло суммы */}
      <div className="flex items-end justify-between gap-3 pb-1">
        <div className="min-w-0">
          <p className="text-[13px] text-ink-muted">Сумма</p>
          <p
            className="tnum mt-0.5 truncate text-[34px] leading-[38px] tracking-[-0.02em]"
            aria-live="polite"
            aria-label={`Введено ${formatAmountTyping(amount)} рублей`}
          >
            {formatAmountTyping(amount)}
            <span className="ml-1 text-[22px] text-ink-faint">₽</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => press('back')}
          aria-label="Стереть цифру"
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted active:bg-surface-2"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 5h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9L3 12l6-7Z" />
            <path d="M12 9.5l5 5M17 9.5l-5 5" />
          </svg>
        </button>
      </div>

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

      {/* Быстрые повторы */}
      {quickPicks.length > 0 && !isEdit && (
        <div className="no-scrollbar -mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
          {quickPicks.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={q.run}
              className="min-h-11 shrink-0 rounded-full bg-surface-2 px-3 text-[13px] text-ink-muted active:opacity-70"
            >
              {q.label}
            </button>
          ))}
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

      {/* Место */}
      <div className="mt-3">
        <label className="block">
          <span className="text-[13px] text-ink-muted">Где</span>
          <input
            value={place}
            onChange={(e) => setPlace(e.target.value.slice(0, 40))}
            placeholder="Пятёрочка, кафе, метро…"
            className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
          />
        </label>
        {recentPlaces.length > 0 && (
          <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto">
            {recentPlaces.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPlace(p)}
                className="min-h-9 shrink-0 rounded-full px-2.5 text-[13px] text-ink-faint active:bg-surface-2"
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Заметка */}
      <div className="mt-3 pb-2">
        <label className="block">
          <span className="text-[13px] text-ink-muted">Заметка</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 120))}
            placeholder="Молоко, хлеб…"
            className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
          />
        </label>
      </div>

      {isEdit && (
        <button
          type="button"
          onClick={remove}
          className="mb-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--r-md)] text-[14px] text-danger active:bg-surface-2"
        >
          <Icon name="trash" size={17} />
          Удалить покупку
        </button>
      )}
    </Sheet>
  )
}
