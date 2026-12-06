import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { addEntry, deleteEntry, updateEntry } from '@/db/repo'
import type { Category, ReceiptItem } from '@/db/types'
import { dominantCategory, guessCategoryId } from '@/features/receipts/dictionary'
import { downloadPhoto, sharePhoto } from '@/features/receipts/photoFolder'
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { todayISO } from '@/lib/date'
import { newId } from '@/lib/ids'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

/**
 * Экран проверки распознанного чека: правим сумму, дату и категорию,
 * смотрим позиции и сохраняем как обычную покупку.
 */
const qtyFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })

/** Количество в чеке — это не деньги: 0,35 кг, а не 0,0035 */
function formatQty(qty: number): string {
  return qtyFormat.format(qty)
}
export function ReceiptReviewSheet() {
  const reduced = useReducedMotion()
  const draft = useReceiptStore((s) => s.draft)
  const reset = useReceiptStore((s) => s.reset)

  const categories = useLiveQuery(
    () => db.categories.where('kind').equals('expense').toArray(),
    [],
    [] as Category[],
  )

  const [total, setTotal] = useState('')
  const [date, setDate] = useState(todayISO())
  const [place, setPlace] = useState('')
  const [categoryId, setCategoryId] = useState('exp-food')
  const [saving, setSaving] = useState(false)
  /** Синхронная защита от второго тапа, пока идёт запись */
  const savingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!draft) return
    setTotal(draft.parsed.totalCents ? String(draft.parsed.totalCents / 100).replace('.', ',') : '')
    setDate(draft.parsed.date ?? todayISO())
    setPlace(draft.parsed.merchant ?? '')
    setCategoryId(dominantCategory(draft.parsed.items))
    setSaving(false)
  }, [draft])

  const cents = parseMoneyInput(total)
  const valid = cents !== null && cents > 0
  const itemsSum = draft?.parsed.items.reduce((sum, item) => sum + item.sumCents, 0) ?? 0

  const sortedCategories = useMemo(
    () => categories.filter((c) => c.archived === 0).sort((a, b) => a.sort - b.sort),
    [categories],
  )

  async function save() {
    if (!draft || !valid || saving || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError(null)
    const safeDate = date > todayISO() ? todayISO() : date
    let entryId: string | null = null

    try {
      const source = draft.source === 'qr' ? 'qr' : draft.source === 'ocr' ? 'receipt' : 'manual'
      entryId = await addEntry({
        kind: 'expense',
        amountCents: cents,
        date: safeDate,
        categoryId,
        ...(place ? { place } : {}),
        source,
      })

      // Фото чека: в отдельный стор, чтобы не тащить его в каждую выборку записей
      let photoId: string | undefined
      if (draft.photo.size > 0) {
        photoId = newId()
        await db.photos.add({ id: photoId, blob: draft.photo, width: 0, height: 0, createdAt: Date.now() })
      }

      const receiptId = newId()
      await db.receipts.add({
        id: receiptId,
        entryId,
        source: draft.source,
        ...(place ? { merchant: place } : {}),
        ...(cents ? { totalCents: cents } : {}),
        ...(draft.parsed.rawText ? { rawText: draft.parsed.rawText } : {}),
        ...(draft.fiscal ? { fiscal: draft.fiscal } : {}),
        ...(photoId ? { photoId } : {}),
        createdAt: Date.now(),
      })
      await updateEntry(entryId, { receiptId })

      if (draft.parsed.items.length > 0) {
        const entryIdForItems = entryId
        const rows: ReceiptItem[] = draft.parsed.items.map((item) => {
          const guessed = guessCategoryId(item.name)
          return {
            id: newId(),
            entryId: entryIdForItems,
            name: item.name,
            qty: item.qty,
            unitCents: item.unitCents,
            sumCents: item.sumCents,
            ...(guessed ? { categoryId: guessed, matchedBy: 'dict' as const } : {}),
          }
        })
        await db.receiptItems.bulkAdd(rows)
      }

      reset()
      toast.show('Чек сохранён как покупка')
    } catch (e) {
      // Не оставляем «получек»: если что-то упало после создания покупки — откатываем
      if (entryId) {
        await deleteEntry(entryId).catch(() => {})
        await db.receipts.where('entryId').equals(entryId).delete().catch(() => {})
        await db.receiptItems.where('entryId').equals(entryId).delete().catch(() => {})
      }
      setError(
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'На телефоне кончилось место для фото. Удалите старые чеки или сохраните без фото.'
          : 'Не удалось сохранить чек. Попробуйте ещё раз.',
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={draft !== null}
      onClose={reset}
      size="full"
      title={draft?.source === 'qr' ? 'Чек по QR' : 'Проверьте чек'}
      footer={
        <div className="pb-1">
          <button
            type="button"
            onClick={save}
            disabled={!valid || saving}
            className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            Сохранить покупку
            {valid && <span className="tnum opacity-90">{formatMoney(cents)}</span>}
          </button>
        </div>
      }
    >
      {draft && (
        <div className="pb-2">
          {draft.engine === 'local' && (
            <p className="mb-2 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-ink-muted">
              Распознано на телефоне: фото никуда не отправлялось.
            </p>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
            <label className="block">
              <span className="text-[13px] text-ink-muted">Итог чека</span>
              <input
                value={total}
                onChange={(e) => setTotal(e.target.value.slice(0, 12))}
                inputMode="decimal"
                placeholder="0"
                className="tnum mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[22px] outline-none placeholder:text-ink-faint focus:border-accent"
              />
            </label>
            <span className="pb-3 text-[13px] text-ink-faint">{draft.source === 'qr' ? 'из QR' : 'из чека'}</span>
          </div>

          <label className="mt-3 block">
            <span className="text-[13px] text-ink-muted">Где</span>            <input
              value={place}
              onChange={(e) => setPlace(e.target.value.slice(0, 40))}
              placeholder="Пятёрочка, Магнит…"
              className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none focus:border-accent"
            />
          </label>

          <label className="mt-3 block">
            <span className="text-[13px] text-ink-muted">Дата</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value || todayISO())}
              className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none focus:border-accent"
            />
          </label>

          <div className="mt-3">
            <p className="text-[13px] text-ink-muted">Категория покупки</p>
            <div className="no-scrollbar -mx-1 mt-1.5 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {sortedCategories.map((c) => {
                const active = categoryId === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategoryId(c.id)}
                    aria-pressed={active}
                    className={`relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] ${
                      active ? 'border-transparent text-accent-ink' : 'border-line text-ink-muted'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="receipt-category-pill"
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

          {draft.parsed.items.length > 0 && (
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <p className="text-[13px] text-ink-muted">Позиции · {draft.parsed.items.length}</p>
                <p className="tnum text-[13px] text-ink-faint">сумма {formatAmount(itemsSum)} ₽</p>
              </div>
              <ul className="mt-1.5 divide-y divide-line/60 rounded-[var(--r-sm)] bg-base">
                {draft.parsed.items.map((item, i) => {
                  const guessed = guessCategoryId(item.name)
                  const cat = sortedCategories.find((c) => c.id === guessed)
                  return (
                    <li key={`${item.name}-${i}`} className="flex items-baseline gap-2 px-3 py-2">
                      <span className="shrink-0 text-[13px]" aria-hidden>
                        {cat?.emoji ?? '•'}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14px]">{item.name}</span>
                      <span className="tnum shrink-0 text-[13px] text-ink-muted">
                        {item.qty !== 1 ? `${formatQty(item.qty)} × ` : ''}
                        {formatAmount(item.unitCents)}
                      </span>
                      <span className="tnum shrink-0 text-[14px]">{formatAmount(item.sumCents)} ₽</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {draft.parsed.warnings.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {draft.parsed.warnings.map((warning) => (
                <li key={warning} className="rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-ink-muted">
                  {warning}
                </li>
              ))}
            </ul>
          )}

          {draft.parsed.rawText && (
            <details className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2">
              <summary className="cursor-pointer text-[13px] text-ink-muted">Показать распознанный текст</summary>
              <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words text-[13px] leading-[1.45] text-ink-faint">
                {draft.parsed.rawText}
              </pre>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(draft.parsed.rawText)
                    toast.show('Текст скопирован')
                  } catch {
                    toast.show('Не удалось скопировать — выделите текст вручную')
                  }
                }}
                className="mt-2 min-h-11 rounded-full px-3 text-[13px] text-accent"
              >
                Скопировать текст
              </button>
            </details>
          )}

          {draft.fiscal && (
            <p className="mt-3 text-[13px] text-ink-faint">
              ФН {draft.fiscal.fn.slice(0, 4)}…{draft.fiscal.fn.slice(-4)} · ФД {draft.fiscal.fd}
            </p>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-[var(--r-sm)] bg-danger/10 px-3 py-2 text-[13px] leading-[1.45] text-danger">
              {error}
            </p>
          )}

          <div className="mt-3 grid gap-2">
            <button
              type="button"
              onClick={async () => {
                const blob = draft.photo
                if (!blob || blob.size === 0) return
                const shared = await sharePhoto(blob)
                if (!shared) downloadPhoto(blob)
                toast.show(shared ? 'Фото отправлено в «Поделиться»' : 'Фото скачано в файлы')
              }}
              className="min-h-11 w-full rounded-[var(--r-sm)] bg-surface-2 text-[14px] text-ink"
            >
              Сохранить фото в галерею
            </button>

            <button
              type="button"
              onClick={reset}
              className="min-h-11 w-full rounded-[var(--r-sm)] text-[14px] text-ink-muted"
            >
              Отменить распознавание
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
