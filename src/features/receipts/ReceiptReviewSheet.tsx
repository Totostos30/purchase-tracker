import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { addEntriesBulk, addEntry, updateEntry } from '@/db/repo'
import type { Category, FamilyMember, Receipt, ReceiptItem } from '@/db/types'
import { guessCategoryId } from '@/features/receipts/dictionary'
import { downloadPhoto, sharePhoto } from '@/features/receipts/photoFolder'
import { receiptFlow, useReceiptStore } from '@/features/receipts/receiptStore'
import { recovery } from '@/features/entries/recoveryStore'
import { MemberChips } from '@/features/family/MemberChips'
import { addFamilyDebts } from '@/features/family/repo'
import { splitEqually } from '@/features/family/split'
import { buildEntries, isIncluded, totalsOf, type DraftItem } from '@/features/receipts/split'
import { todayISO } from '@/lib/date'
import { newId } from '@/lib/ids'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { currencySymbol } from '@/lib/currency'
import { useReveal } from '@/ui/useReveal'

/**
 * Экран проверки чека.
 *
 * Каждая позиция — отдельная запись в истории трат. Итог чека не вводится руками:
 * он нужен только для сверки с суммой позиций. У каждой позиции можно выбрать,
 * на сколько частей её делим (1–4) — запись сохранится уже как ваша доля.
 */
export function ReceiptReviewSheet() {
  const draft = useReceiptStore((s) => s.draft)
  const reviewOpen = useReceiptStore((s) => s.reviewOpen)
  const closeReview = useReceiptStore((s) => s.closeReview)
  const reset = useReceiptStore((s) => s.reset)

  /**
   * Закрыли проверку чека, не сохранив: 10 секунд можно вернуться через
   * стрелку на таббаре. Крестик рядом выбрасывает черновик.
   */
  function accidentalClose() {
    closeReview()
    recovery.arm('receipt', () => receiptFlow.openReview(), () => receiptFlow.reset())
  }

  /** Полный отказ от черновика: сохранение, «Отменить распознавание», крестик */
  function discard() {
    recovery.clear()
    reset()
  }

  const categories = useLiveQuery(
    () => db.categories.where('kind').equals('expense').toArray(),
    [],
    [] as Category[],
  )
  const familyMembers = useLiveQuery(
    () => db.familyMembers.where('archived').equals(0).sortBy('sort'),
    [],
    [] as FamilyMember[],
  )

  const [items, setItems] = useState<DraftItem[]>([])
  const [date, setDate] = useState(todayISO())
  const [singleAmount, setSingleAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** у какой позиции открыт список категорий */
  const [openCategory, setOpenCategory] = useState<number | null>(null)
  const savingRef = useRef(false)

  useEffect(() => {
    if (!draft) return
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
          memberIds: [],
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

  // Итог чека нужен только для сверки: если расходится — предупреждаем
  const mismatchCents =
    hasItems && receiptTotal ? Math.abs(totals.itemsCents - receiptTotal) : 0
  const mismatch = mismatchCents > Math.max(100, Math.round((receiptTotal ?? 0) * 0.01))

  const singleCents = parseMoneyInput(singleAmount)
  const canSave = hasItems ? totals.includedCount > 0 : singleCents !== null && singleCents > 0

  function setItemMembers(index: number, memberId: string) {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item
        const active = item.memberIds.includes(memberId)
        const next = active
          ? item.memberIds.filter((id) => id !== memberId)
          : [...item.memberIds, memberId]
        if (!active && item.sumCents < next.length + 1) {
          toast.show('Позиция слишком маленькая для такого числа людей')
          return item
        }
        return { ...item, memberIds: next }
      }),
    )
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
      const entrySource = draft.source === 'ocr' ? 'receipt' : 'manual'
      const receiptSource: Receipt['source'] =
        draft.source === 'qr' ? 'qr' : draft.source === 'ocr' ? 'ocr' : 'manual'
      let photoId: string | undefined
      if (draft.photo.size > 0) {
        photoId = newId()
        await db.photos.add({ id: photoId, blob: draft.photo, width: 0, height: 0, createdAt: Date.now() })
      }

      const receiptId = newId()
      const fiscal = draft.parsed.fiscal
      const receiptBase = {
        id: receiptId,
        source: receiptSource,
        ...(fiscal?.fn && fiscal?.fd && fiscal?.fp
          ? {
              fiscal: {
                fn: fiscal.fn,
                fd: fiscal.fd,
                fp: fiscal.fp,
                ...(draft.parsed.operationType ? { kind: String(draft.parsed.operationType) } : {}),
              },
            }
          : {}),
        ...(receiptTotal ? { totalCents: receiptTotal } : {}),
        ...(draft.parsed.rawText ? { rawText: draft.parsed.rawText } : {}),
        ...(photoId ? { photoId } : {}),
        createdAt: Date.now(),
      }

      if (hasItems) {
        const built = buildEntries(items, familyMembers)
        const ids = await addEntriesBulk(
          built.map((entry) => ({
            kind: 'expense' as const,
            amountCents: entry.amountCents,
            date: safeDate,
            source: entrySource,
            ...(entry.title ? { title: entry.title } : {}),
            ...(entry.note ? { note: entry.note } : {}),
            ...(entry.familyTotalCents ? { familyTotalCents: entry.familyTotalCents } : {}),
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
        built.forEach((entry, index) => {
          const item = items[entry.itemIndex]
          const entryId = ids[index]
          if (!item || !entryId) return
          rows.push({
            id: newId(),
            entryId,
            name: item.name,
            qty: item.qty,
            unitCents: item.unitCents,
            sumCents: item.sumCents,
            ...(item.categoryId ? { categoryId: item.categoryId, matchedBy: 'dict' as const } : {}),
          })
        })
        if (rows.length > 0) await db.receiptItems.bulkAdd(rows)

        // Доли выбранных людей — в семейные долги (по каждой позиции отдельно)
        const debtRows = built
          .map((entry, index) => ({
            entryId: ids[index],
            totalCents: entry.familyTotalCents ?? 0,
            date: safeDate,
            memberIds: entry.memberShares.map((share) => share.memberId),
          }))
          .filter(
            (row): row is { entryId: string; totalCents: number; date: string; memberIds: string[] } =>
              Boolean(row.entryId) && row.memberIds.length > 0,
          )
        if (debtRows.length > 0) await addFamilyDebts(debtRows)

        discard()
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
          categoryId: 'exp-other',
          receiptId,
        })
        await db.receipts.add({ ...receiptBase, entryId })
        await updateEntry(entryId, { receiptId })
        discard()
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
      open={draft !== null && reviewOpen}
      onClose={accidentalClose}
      size="full"
      title="Проверьте чек"
      footer={
        <div className="pb-1">
          <button
            type="button"
            onClick={save}
            disabled={!canSave || saving}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-body font-medium text-accent-ink disabled:opacity-40"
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
          {/* Дата */}
          <div className="grid grid-cols-[150px] gap-2">
            <label className="block">
              <span className="text-caption text-ink-muted">Дата</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value || todayISO())}
                className="mt-1 w-full rounded-sm border border-line-input bg-base px-3 py-2.5 text-body outline-none focus:border-accent"
              />
            </label>
          </div>

          {hasItems ? (
            <>
              {/* Сверка с итогом чека — только для контроля */}
              <div
                className={`mt-3 rounded-sm px-3 py-2 text-caption leading-[1.45] ${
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
                {' '}· ваша доля: <span className="tnum">{formatMoney(totals.shareCents)}</span>
                {totals.debtCents > 0 && (
                  <>
                    {' '}· в долг: <span className="tnum">{formatMoney(totals.debtCents)}</span>
                  </>
                )}
              </div>

              {/* Позиции */}
              <ul className="mt-3 space-y-2">
                {items.map((item, index) => {
                  const category = categoryById.get(item.categoryId ?? '')
                  const included = isIncluded(item)
                  const split = item.memberIds.length
                    ? (() => {
                        try {
                          return splitEqually(item.sumCents, item.memberIds)
                        } catch {
                          return null
                        }
                      })()
                    : null
                  return (
                    <li
                      key={`${item.name}-${index}`}
                      className={`rounded-sm bg-base px-3 py-2.5 ${included ? '' : 'opacity-55'}`}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => setOpenCategory(openCategory === index ? null : index)}
                          className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-sm bg-surface-2 text-body active:opacity-80"
                          aria-label={`Категория позиции: ${item.name}`}
                          aria-expanded={openCategory === index}
                        >
                          <Icon name={(category?.icon ?? 'tag') as IconName} size={20} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-body leading-snug [overflow-wrap:anywhere] ${
                              included ? '' : 'line-through'
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="mt-0.5 text-caption leading-snug text-ink-muted [overflow-wrap:anywhere]">
                            {item.qty !== 1 ? `${formatQty(item.qty)} × ${formatAmount(item.unitCents)} · ` : ''}
                            {category?.name ?? 'Без категории'}
                            {!included && ' · не сохраняем'}
                          </p>
                        </div>
                        <div className="shrink-0 whitespace-nowrap text-right">
                          <p
                            className={`tnum text-body ${
                              !included ? 'text-ink-faint line-through' : split ? 'text-ink-muted' : 'text-ink'
                            }`}
                          >
                            {formatAmount(item.sumCents)} {currencySymbol()}
                          </p>
                          {included && split && (
                            <p className="tnum text-body text-accent">
                              {formatAmount(split.myCents)} {currencySymbol()}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-start gap-2">
                        <span className="mt-2 shrink-0 text-caption text-ink-faint">Делим:</span>
                        <div className="min-w-0 flex-1">
                          {familyMembers.length > 0 ? (
                            <MemberChips
                              compact
                              members={familyMembers}
                              selected={item.memberIds}
                              onToggle={(memberId) => setItemMembers(index, memberId)}
                              label={`С кем делим: ${item.name}`}
                            />
                          ) : (
                            <span className="text-caption leading-8 text-ink-muted">только я</span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setItemIncluded(index, !included)}
                          aria-pressed={!included}
                          aria-label={`${included ? 'Убрать из чека' : 'Вернуть в чек'}: ${item.name}`}
                          className={`relative ml-auto grid size-8 shrink-0 place-items-center rounded-full after:absolute after:-inset-[3px] after:rounded-full after:content-[''] ${
                            included ? 'bg-surface-2 text-ink-muted' : 'bg-accent/15 text-accent'
                          }`}
                        >
                          <Icon name={included ? 'close' : 'undo'} size={16} />
                        </button>
                      </div>

                      {openCategory === index && (
                        <ItemCategoryPicker
                          categories={categories}
                          selectedId={item.categoryId}
                          onPick={(categoryId) => {
                            setItemCategory(index, categoryId)
                            setOpenCategory(null)
                          }}
                        />
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          ) : (
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
              <label className="block">
                <span className="text-caption text-ink-muted">Сумма покупки</span>
                <input
                  value={singleAmount}
                  onChange={(e) => setSingleAmount(e.target.value.slice(0, 12))}
                  inputMode="decimal"
                  placeholder="0"
                  className="tnum mt-1 w-full rounded-sm border border-line-input bg-base px-3 py-2.5 text-num-lg outline-none placeholder:text-ink-faint focus:border-accent"
                />
              </label>
              <span className="pb-3 text-caption text-ink-faint">
                {'вручную'}
              </span>
              <p className="col-span-2 text-caption leading-[1.45] text-ink-muted">
                В этом чеке не распознаны позиции, поэтому сохраним одной покупкой. Позиции появятся,
                если сфотографировать чек с текстом чековой ленты.
              </p>
            </div>
          )}

          {draft.parsed.warnings.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {draft.parsed.warnings.map((warning) => (
                <li key={warning} className="rounded-sm bg-surface-2 px-3 py-2 text-caption leading-[1.45] text-ink-muted">
                  {warning}
                </li>
              ))}
            </ul>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-sm bg-danger/10 px-3 py-2 text-caption leading-[1.45] text-danger">
              {error}
            </p>
          )}

          {draft.parsed.rawText && (
            <details className="mt-3 rounded-sm bg-surface-2 px-3 py-2">
              <summary className="cursor-pointer text-caption text-ink-muted">Показать распознанный текст</summary>
              <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words text-caption leading-[1.45] text-ink-faint">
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
                className="mt-2 min-h-11 rounded-full px-3 text-caption text-accent"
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
              className="min-h-11 w-full rounded-sm bg-surface-2 text-small text-ink"
            >
              Сохранить фото в галерею
            </button>

            <button
              type="button"
              onClick={discard}
              className="min-h-11 w-full rounded-sm text-small text-ink-muted"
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

function ItemCategoryPicker({
  categories,
  selectedId,
  onPick,
}: {
  categories: Category[]
  selectedId?: string
  onPick: (categoryId: string) => void
}) {
  const ref = useReveal<HTMLDivElement>(true, { skipInitial: false })

  return (
    <div ref={ref} className="mt-2 rounded-sm bg-surface-2 p-2">
      <p className="px-1 pb-1 text-caption text-ink-muted">Категория</p>
      <div className="no-scrollbar flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto">
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => onPick(category.id)}
            aria-pressed={selectedId === category.id}
            className={`flex min-h-11 items-center gap-1.5 rounded-full px-3 text-caption ${
              selectedId === category.id
                ? 'bg-accent font-medium text-accent-ink'
                : 'bg-base text-ink'
            }`}
          >
            <Icon name={category.icon as IconName} size={16} />
            <span className="whitespace-nowrap">{category.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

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
