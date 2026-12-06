import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { addEntriesBulk, addEntry, updateEntry } from '@/db/repo'
import type { Category, Receipt, ReceiptItem } from '@/db/types'
import { guessCategoryId } from '@/features/receipts/dictionary'
import { downloadPhoto, sharePhoto } from '@/features/receipts/photoFolder'
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { buildEntries, clampSplit, isIncluded, MAX_SPLIT, shareCents, totalsOf, type DraftItem } from '@/features/receipts/split'
import { todayISO } from '@/lib/date'
import { newId } from '@/lib/ids'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

/**
 * Экран проверки чека.
 *
 * Каждая позиция — отдельная запись в истории трат. Итог чека не вводится руками:
 * он нужен только для сверки с суммой позиций. У каждой позиции можно выбрать,
 * на сколько частей её делим (1–4) — запись сохранится уже как ваша доля.
 */
export function ReceiptReviewSheet() {
  const draft = useReceiptStore((s) => s.draft)
  const reset = useReceiptStore((s) => s.reset)

  const categories = useLiveQuery(
    () => db.categories.where('kind').equals('expense').toArray(),
    [],
    [] as Category[],
  )

  const [items, setItems] = useState<DraftItem[]>([])
  const [place, setPlace] = useState('')
  const [date, setDate] = useState(todayISO())
  const [singleAmount, setSingleAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** у какой позиции открыт список категорий */
  const [openCategory, setOpenCategory] = useState<number | null>(null)
  const savingRef = useRef(false)

  useEffect(() => {
    if (!draft) return
    setPlace(draft.parsed.merchant ?? '')
    setDate(draft.parsed.date ?? todayISO())
    setSingleAmount(draft.parsed.totalCents ? String(draft.parsed.totalCents / 100).replace('.', ',') : '')
    setItems(
      draft.parsed.items.map((item) => {
        const categoryId = guessCategoryId(item.name)
        return {
          name: item.name,
          qty: item.qty,
          unitCents: item.unitCents,
          sumCents: item.sumCents,
          split: 1,
          ...(categoryId ? { categoryId } : {}),
        }
      }),
    )
    setError(null)
    setSaving(false)
  }, [draft])

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const hasItems = items.length > 0
  const totals = totalsOf(items)
  const receiptTotal = draft?.parsed.totalCents
  const splitAny = items.some((item) => item.split > 1 && isIncluded(item))

  // Итог чека нужен только для сверки: если расходится — предупреждаем
  const mismatchCents =
    hasItems && receiptTotal ? Math.abs(totals.itemsCents - receiptTotal) : 0
  const mismatch = mismatchCents > Math.max(100, Math.round((receiptTotal ?? 0) * 0.01))

  const singleCents = parseMoneyInput(singleAmount)
  const canSave = hasItems ? totals.includedCount > 0 : singleCents !== null && singleCents > 0

  function setItemSplit(index: number, split: number) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, split: clampSplit(split) } : item)))
  }

  function splitAll(split: number) {
    setItems((prev) => prev.map((item) => ({ ...item, split: clampSplit(split) })))
  }

  function setItemCategory(index: number, categoryId: string) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, categoryId } : item)))
  }

  /** Вычеркнуть позицию из чека: куплено другому человеку, деньги вернут переводом */
  function setItemIncluded(index: number, included: boolean) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, included } : item)))
  }

  async function save() {
    if (!draft || saving || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError(null)
    const safeDate = date > todayISO() ? todayISO() : date

    try {
      const entrySource = draft.source === 'qr' ? 'qr' : draft.source === 'ocr' ? 'receipt' : 'manual'
      const receiptSource: Receipt['source'] =
        draft.source === 'qr' ? 'qr' : draft.source === 'ocr' ? 'ocr' : 'manual'
      let photoId: string | undefined
      if (draft.photo.size > 0) {
        photoId = newId()
        await db.photos.add({ id: photoId, blob: draft.photo, width: 0, height: 0, createdAt: Date.now() })
      }

      const receiptId = newId()
      const receiptBase = {
        id: receiptId,
        source: receiptSource,
        ...(place ? { merchant: place } : {}),
        ...(receiptTotal ? { totalCents: receiptTotal } : {}),
        ...(draft.parsed.rawText ? { rawText: draft.parsed.rawText } : {}),
        ...(draft.fiscal ? { fiscal: draft.fiscal } : {}),
        ...(photoId ? { photoId } : {}),
        createdAt: Date.now(),
      }

      if (hasItems) {
        const built = buildEntries(items, place)
        const ids = await addEntriesBulk(
          built.map((entry) => ({
            kind: 'expense' as const,
            amountCents: entry.amountCents,
            date: safeDate,
            source: entrySource,
            ...(entry.title ? { title: entry.title } : {}),
            ...(entry.place ? { place: entry.place } : {}),
            ...(entry.note ? { note: entry.note } : {}),
            ...(entry.split ? { split: entry.split } : {}),
            ...(entry.categoryId ? { categoryId: entry.categoryId } : {}),
          })),
        )

        await db.receipts.add({ ...receiptBase, entryId: ids[0]! })
        await db.entries
          .where('id')
          .anyOf(ids)
          .modify((entry) => {
            entry.receiptId = receiptId
          })

        const rows: ReceiptItem[] = []
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!
          const entryId = ids[i]
          if (!entryId) continue
          rows.push({
            id: newId(),
            entryId,
            name: item.name,
            qty: item.qty,
            unitCents: item.unitCents,
            sumCents: item.sumCents,
            ...(item.categoryId ? { categoryId: item.categoryId, matchedBy: 'dict' as const } : {}),
          })
        }
        if (rows.length > 0) await db.receiptItems.bulkAdd(rows)

        reset()
        toast.show(`Сохранено позиций: ${ids.length}`)
      } else {
        // QR даёт только сумму, ручной ввод — тоже: сохраняем одной покупкой
        const cents = singleCents
        if (!cents) throw new Error('Введите сумму')
        const entryId = await addEntry({
          kind: 'expense',
          amountCents: cents,
          date: safeDate,
          source: entrySource,
          ...(place ? { place } : {}),
          categoryId: 'exp-other',
          receiptId,
        })
        await db.receipts.add({ ...receiptBase, entryId })
        await updateEntry(entryId, { receiptId })
        reset()
        toast.show('Чек сохранён как покупка')
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') {
        setError('На телефоне кончилось место для фото. Удалите старые чеки или сохраните без фото.')
      } else {
        setError(e instanceof Error ? e.message : 'Не удалось сохранить чек. Попробуйте ещё раз.')
      }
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
            disabled={!canSave || saving}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent px-4 text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            {hasItems ? `Сохранить ${totals.includedCount} ${plural(totals.includedCount)}` : 'Сохранить покупку'}
            <span className="tnum opacity-90">
              {formatMoney(hasItems ? totals.shareCents : (singleCents ?? 0))}
            </span>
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

          {/* Магазин и дата */}
          <div className="grid grid-cols-[minmax(0,1fr)_150px] gap-2">
            <label className="block">
              <span className="text-[13px] text-ink-muted">Магазин</span>
              <input
                value={place}
                onChange={(e) => setPlace(e.target.value.slice(0, 40))}
                placeholder="Пятёрочка, Магнит…"
                className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="text-[13px] text-ink-muted">Дата</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value || todayISO())}
                className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none focus:border-accent"
              />
            </label>
          </div>

          {hasItems ? (
            <>
              {/* Сверка с итогом чека — только для контроля */}
              <div
                className={`mt-3 rounded-[var(--r-sm)] px-3 py-2 text-[13px] leading-[1.45] ${
                  mismatch ? 'bg-danger/10 text-danger' : 'bg-surface-2 text-ink-muted'
                }`}
              >
                Позиции: <span className="tnum">{formatMoney(totals.itemsCents)}</span>
                {receiptTotal ? (
                  <>
                    {' '}
                    · в чеке: <span className="tnum">{formatMoney(receiptTotal)}</span>
                    {mismatch ? ` · расходится на ${formatMoney(mismatchCents)}` : ' · сходится'}
                  </>
                ) : null}
                {totals.excludedCents > 0 && ` · исключено: ${formatMoney(totals.excludedCents)}`}
                {(totals.excludedCents > 0 || splitAny) && (
                  <>
                    {' '}
                    · сохраним: <span className="tnum">{formatMoney(totals.shareCents)}</span>
                  </>
                )}
              </div>

              {/* Поделить всё сразу */}
              <div className="mt-3 flex items-center gap-2">
                <span className="text-[13px] text-ink-muted">Поделить всё</span>
                <div className="flex gap-1" role="group" aria-label="Поделить все позиции">
                  {Array.from({ length: MAX_SPLIT }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => splitAll(n)}
                      className="grid size-11 place-items-center rounded-full bg-surface-2 text-[15px] text-ink active:opacity-80"
                      aria-label={`Поделить все позиции на ${n}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                {splitAny && (
                  <span className="tnum text-[13px] text-ink-muted">ваша доля {formatMoney(totals.shareCents)}</span>
                )}
              </div>

              {/* Позиции */}
              <ul className="mt-3 space-y-2">
                {items.map((item, index) => {
                  const category = categoryById.get(item.categoryId ?? '')
                  const included = isIncluded(item)
                  return (
                    <li
                      key={`${item.name}-${index}`}
                      className={`rounded-[var(--r-sm)] bg-base px-3 py-2.5 ${included ? '' : 'opacity-55'}`}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => setOpenCategory(openCategory === index ? null : index)}
                          className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-[16px] active:opacity-80"
                          aria-label={`Категория позиции: ${item.name}`}
                          aria-expanded={openCategory === index}
                        >
                          {category?.emoji ?? '•'}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={`text-[15px] leading-snug ${included ? '' : 'line-through'}`}>{item.name}</p>
                          <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">
                            {item.qty !== 1 ? `${formatQty(item.qty)} × ${formatAmount(item.unitCents)} · ` : ''}
                            {category?.name ?? 'Без категории'}
                            {!included && ' · не сохраняем'}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`tnum text-[15px] ${item.split > 1 || !included ? 'text-ink-faint line-through' : 'text-ink'}`}>
                            {formatAmount(item.sumCents)} ₽
                          </p>
                          {included && item.split > 1 && (
                            <p className="tnum text-[15px] text-accent">{formatAmount(shareCents(item.sumCents, item.split))} ₽</p>
                          )}
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1">
                        <span className="mr-0.5 text-[13px] text-ink-faint">Делим на</span>
                        {Array.from({ length: MAX_SPLIT }, (_, i) => i + 1).map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setItemSplit(index, n)}
                            aria-pressed={item.split === n}
                            disabled={!included}
                            aria-label={`${item.name}: поделить на ${n}`}
                            className={`relative grid size-8 place-items-center rounded-full text-[14px] after:absolute after:-inset-[3px] after:rounded-full after:content-[''] disabled:opacity-40 ${
                              item.split === n ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-2 text-ink-muted'
                            }`}
                          >
                            {n}
                          </button>
                        ))}

                        <button
                          type="button"
                          onClick={() => setItemIncluded(index, !included)}
                          aria-pressed={!included}
                          aria-label={`${included ? 'Убрать из чека' : 'Вернуть в чек'}: ${item.name}`}
                          className={`relative ml-auto grid size-8 place-items-center rounded-full after:absolute after:-inset-[3px] after:rounded-full after:content-[''] ${
                            included ? 'bg-surface-2 text-ink-muted' : 'bg-accent/15 text-accent'
                          }`}
                        >
                          <Icon name={included ? 'close' : 'undo'} size={15} />
                        </button>
                      </div>

                      {openCategory === index && (
                        <div className="mt-2 rounded-[var(--r-sm)] bg-surface-2 p-2">
                          <p className="px-1 pb-1 text-[13px] text-ink-muted">Категория</p>
                          <div className="no-scrollbar flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto">
                            {categories.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setItemCategory(index, c.id)
                                  setOpenCategory(null)
                                }}
                                aria-pressed={item.categoryId === c.id}
                                className={`flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[13px] ${
                                  item.categoryId === c.id
                                    ? 'bg-accent font-medium text-accent-ink'
                                    : 'bg-base text-ink'
                                }`}
                              >
                                <span aria-hidden>{c.emoji}</span>
                                <span className="whitespace-nowrap">{c.name}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          ) : (
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
              <label className="block">
                <span className="text-[13px] text-ink-muted">Сумма покупки</span>
                <input
                  value={singleAmount}
                  onChange={(e) => setSingleAmount(e.target.value.slice(0, 12))}
                  inputMode="decimal"
                  placeholder="0"
                  className="tnum mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[22px] outline-none placeholder:text-ink-faint focus:border-accent"
                />
              </label>
              <span className="pb-3 text-[13px] text-ink-faint">
                {draft.source === 'qr' ? 'из QR' : 'вручную'}
              </span>
              <p className="col-span-2 text-[13px] leading-[1.45] text-ink-muted">
                В этом чеке не распознаны позиции, поэтому сохраним одной покупкой. Позиции появятся,
                если сфотографировать чек с текстом чековой ленты.
              </p>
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

          {error && (
            <p role="alert" className="mt-3 rounded-[var(--r-sm)] bg-danger/10 px-3 py-2 text-[13px] leading-[1.45] text-danger">
              {error}
            </p>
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

const qtyFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })

function formatQty(qty: number): string {
  return qtyFormat.format(qty)
}

function plural(n: number): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return 'позицию'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'позиции'
  return 'позиций'
}
