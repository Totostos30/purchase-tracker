import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { addEntry, assignToGroup, deleteEntry, updateEntry } from '@/db/repo'
import { useEditorStore } from '@/features/entries/editorStore'
import { markSaved } from '@/features/entries/recentSave'
import { receiptFlow } from '@/features/receipts/receiptStore'
import { addDays, todayISO } from '@/lib/date'
import { formatMoney, parseMoneyInput } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'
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
  const draft = useEditorStore((s) => s.draft)
  const close = useEditorStore((s) => s.close)
  const reduced = useReducedMotion()

  const categories = useLiveQuery(
    () => db.categories.where('kind').equals('expense').toArray(),
    [],
    [],
  )

  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<string>('exp-other')
  const [date, setDate] = useState(todayISO())
  const [groupTitle, setGroupTitle] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const amountRef = useRef<HTMLInputElement>(null)

  // Название группы для подписи «В группе «…»»
  useEffect(() => {
    let cancelled = false
    if (!open || !entry?.groupId) {
      setGroupTitle(null)
      return
    }
    void db.groups.get(entry.groupId).then((group) => {
      if (!cancelled) setGroupTitle(group?.title ?? 'Группа покупок')
    })
    return () => {
      cancelled = true
    }
  }, [open, entry?.groupId, entry?.id])

  useEffect(() => {
    if (!open) return
    const amountCents = entry?.amountCents ?? draft?.amountCents
    setAmount(amountCents ? String(amountCents / 100).replace('.', ',') : '')
    setCategoryId(entry?.categoryId ?? 'exp-other')
    setDate(entry?.date ?? draft?.date ?? todayISO())
    setTitle(entry?.title ?? draft?.title ?? '')
    setSaving(false)
    // сразу вводим сумму — это первое, что нужно
    setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 250)
  }, [open, entry, draft])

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
        markSaved(id)
        toast.show('Покупка обновлена')
      } else {
        const newId = await addEntry({
          kind: 'expense',
          amountCents: cents,
          categoryId,
          date: safeDate,
          ...(name ? { title: name } : {}),
          ...(draft?.note ? { note: draft.note } : {}),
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

      {/* Название покупки и вход в скан — одной строкой */}
      <div className="mt-3">
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="text-[13px] text-ink-muted">Название покупки</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 60))}
              placeholder="Молоко, обед, метро…"
              enterKeyHint="next"
              className="mt-1 min-h-[48px] w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
            />
          </label>
          {!isEdit && (
            <button
              type="button"
              onClick={() => {
                close()
                receiptFlow.open()
              }}
              aria-label="Сканировать чек"
              className="grid size-[48px] shrink-0 place-items-center rounded-[var(--r-sm)] bg-surface-2 text-ink-muted active:opacity-80"
            >
              <Icon name="camera" size={21} />
            </button>
          )}
        </div>
      </div>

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
                  <Icon name={c.icon as IconName} size={15} />
                </span>
                <span className="relative">{c.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Группа: показываем, если покупка входит в группу */}
      {isEdit && entry?.groupId && groupTitle && (
        <div className="mt-3 flex items-center gap-2 rounded-[var(--r-sm)] bg-surface px-3.5 py-2.5">
          <Icon name="receipt" size={16} className="shrink-0 text-ink-muted" />
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink-muted">
            В группе «{groupTitle}»
          </span>
          <button
            type="button"
            onClick={() => {
              void assignToGroup([entry.id], null)
              toast.show('Покупка убрана из группы')
              close()
            }}
            className="min-h-9 shrink-0 rounded-full px-3 text-[13px] text-ink-muted active:bg-surface-2"
          >
            Убрать из группы
          </button>
        </div>
      )}

      {/* Дата */}
      <div className="mb-3 mt-3">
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