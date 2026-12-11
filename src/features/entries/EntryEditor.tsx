import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import type { FamilyShare } from '@/db/types'
import { addEntry, assignToGroup, deleteEntry, updateEntry } from '@/db/repo'
import { MemberChips } from '@/features/family/MemberChips'
import {
  FamilyError,
  addFamilyDebts,
  removeFamilyDebts,
  replaceFamilyDebts,
} from '@/features/family/repo'
import { splitEqually } from '@/features/family/split'
import { editor, useEditorStore } from '@/features/entries/editorStore'
import { recovery } from '@/features/entries/recoveryStore'
import { warmReceiptThumbs } from '@/features/receipts/thumbCache'
import { markSaved } from '@/features/entries/recentSave'
import { receiptFlow } from '@/features/receipts/receiptStore'
import { addDays, todayISO } from '@/lib/date'
import { formatMoney, parseMoneyInput } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { currencySymbol } from '@/lib/currency'
import { tapHaptic } from '@/lib/haptics'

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
  /** Крестик на таббаре просит закрыть форму: сохраним снимок в историю */
  const closeRequest = useEditorStore((s) => s.closeRequest)
  const reduced = useReducedMotion()

  const categories = useLiveQuery(
    () => db.categories.where('kind').equals('expense').toArray(),
    [],
    [],
  )
  const familyMembers = useLiveQuery(
    () => db.familyMembers.where('archived').equals(0).sortBy('sort'),
    [],
    [],
  )
  /** Уже сохранённые доли этой покупки (если правят существующую) */
  const entryShares = useLiveQuery(
    (): Promise<FamilyShare[]> =>
      entry
        ? db.familyShares.where('entryId').equals(entry.id).toArray()
        : Promise.resolve([]),
    [entry?.id],
    [] as FamilyShare[],
  )

  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<string>('exp-other')
  const [date, setDate] = useState(todayISO())
  const [groupTitle, setGroupTitle] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const accidentalRef = useRef<() => void>(() => {})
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
    // При восстановлении формы подставляем сохранённый черновик
    const draft = entry ? null : editor.takeDraft()
    const initialCents = entry ? (entry.familyTotalCents ?? entry.amountCents) : null
    setAmount(
      draft?.amount ??
        (initialCents !== null ? String(initialCents / 100).replace('.', ',') : ''),
    )
    setCategoryId(draft?.categoryId ?? entry?.categoryId ?? 'exp-other')
    setDate(draft?.date ?? entry?.date ?? todayISO())
    setTitle(draft?.title ?? entry?.title ?? '')
    setSaving(false)
    // сразу вводим сумму, но после выезда шита: клавиатура не должна
    // открываться в середине анимации и ронять кадры
    setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 380)
  }, [open, entry])

  // Таббар попросил закрыть форму своим крестиком: закрываем «как пользователь»,
  // чтобы сработало окно возврата к черновику
  useEffect(() => {
    if (!closeRequest) return
    editor.clearCloseRequest()
    if (open) accidentalRef.current()
  }, [closeRequest, open])

  // Превью чеков греются заранее: через 0,5 с после открытия формы покупки.
  // К моменту «Скан чека → Из папки» миниатюры уже в кэше и не дёргают интерфейс.
  useEffect(() => {
    if (!open || entry) return
    const timer = setTimeout(() => {
      void warmReceiptThumbs()
    }, 500)
    return () => clearTimeout(timer)
  }, [open, entry])

  // Для редактирования: подтягиваем уже сохранённых участников
  useEffect(() => {
    if (!open) return
    setMemberIds(entryShares.map((share) => share.memberId))
  }, [open, entry?.id, entryShares])

  const cents = parseMoneyInput(amount)
  const familyMin = memberIds.length > 0 ? memberIds.length + 1 : 1
  const valid = cents !== null && cents >= familyMin
  const familySplit = useMemo(() => {
    if (memberIds.length === 0 || cents === null) return null
    try {
      return splitEqually(cents, memberIds)
    } catch {
      return null
    }
  }, [cents, memberIds])
  const selectedMembers = useMemo(
    () => familyMembers.filter((member) => memberIds.includes(member.id)),
    [familyMembers, memberIds],
  )
  const isEdit = entry !== null

  const sortedCategories = useMemo(
    () => categories.filter((c) => c.archived === 0).sort((a, b) => a.sort - b.sort),
    [categories],
  )

  function toggleMember(memberId: string) {
    setMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    )
  }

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
      const totalCents = cents ?? 0
      const split = familySplit
      const myCents = split ? split.myCents : totalCents
      const names = selectedMembers.map((member) => member.name).join(', ')
      const familyNote = split
        ? `1/${memberIds.length + 1} от ${formatMoney(totalCents)}${names ? ` · ${names}` : ''}`
        : undefined

      if (id) {
        // Сначала пересобираем доли: если по человеку уже возвращали деньги,
        // FamilyError остановит изменение до порчи записи
        const existingShares = await db.familyShares.where('entryId').equals(id).count()
        if (existingShares > 0 || split) {
          if (split) {
            await replaceFamilyDebts({
              entryId: id,
              totalCents,
              date: safeDate,
              memberIds,
            })
          } else {
            await removeFamilyDebts(id)
          }
        }

        await updateEntry(id, {
          amountCents: myCents,
          categoryId,
          date: safeDate,
          title: name,
          familyTotalCents: split ? totalCents : undefined,
          note: familyNote,
        })
        markSaved(id)
        toast.show('Покупка обновлена')
      } else {
        const newId = await addEntry({
          kind: 'expense',
          amountCents: myCents,
          categoryId,
          date: safeDate,
          ...(name ? { title: name } : {}),
          ...(split ? { familyTotalCents: totalCents } : {}),
          ...(familyNote ? { note: familyNote } : {}),
          source: 'manual',
        })
        if (split) {
          await addFamilyDebts([{ entryId: newId, totalCents, date: safeDate, memberIds }])
        }
        toast.show('Покупка добавлена', {
          label: 'Отменить',
          onClick: () => {
            void (async () => {
              try {
                await removeFamilyDebts(newId)
              } catch {
                /* долг уже вернули — запись останется, но без долей */
              }
              await deleteEntry(newId)
            })()
          },
        })
      }
      tapHaptic('medium')
      recovery.clear()
      close()
    } catch (error) {
      if (error instanceof FamilyError) toast.show(error.message)
      else toast.show('Не удалось сохранить покупку')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  /**
   * Закрытие мимо сохранения (фон, Esc, свайп, крестик). Если в форме уже что-то
   * введено, 10 секунд на таббаре можно вернуться и не набирать заново.
   */
  function accidentalClose() {
    const hasData = amount.trim() !== '' || title.trim() !== ''
    if (!entry && hasData && !saving) {
      const snapshot = { amount, categoryId, date, title }
      recovery.arm('purchase', () => editor.openCreate(snapshot), () => {})
    }
    close()
  }

  // Актуальная версия закрытия для эффекта выше
  accidentalRef.current = accidentalClose

  async function remove() {
    if (!entry) return
    const existingShares = await db.familyShares.where('entryId').equals(entry.id).count()
    try {
      if (existingShares > 0) await removeFamilyDebts(entry.id)
    } catch (error) {
      if (error instanceof FamilyError) toast.show(error.message)
      else toast.show('Не удалось удалить покупку')
      return
    }

    const snapshot = { ...entry }
    await deleteEntry(entry.id)
    tapHaptic('medium')
    recovery.clear()
    close()
    if (existingShares > 0) {
      // Доли уже сняты с долга — восстанавливать одну запись без них нельзя
      toast.show('Покупка и её доли удалены')
      return
    }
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
      onClose={accidentalClose}
      size="full"
      title={isEdit ? 'Покупка' : 'Новая покупка'}
      footer={
        <div className="pb-1">
          <button
            type="button"
            onClick={save}
            disabled={!valid || saving}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-md bg-accent text-body font-medium text-accent-ink disabled:opacity-40"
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
          <span className="text-caption text-ink-muted">Сумма</span>
          <div className="mt-1 flex items-center gap-2 rounded-sm border border-line-input bg-base px-3 focus-within:border-accent">
            <input
              ref={amountRef}
              value={formatAmountTyping(amount)}
              onChange={(e) => setAmount(e.target.value.slice(0, 12))}
              inputMode="decimal"
              placeholder="0"
              aria-label="Сумма покупки"
              aria-describedby="entry-amount-hint"
              className="tnum min-h-[56px] w-full bg-transparent text-display outline-none placeholder:text-ink-faint"
            />
            <span className="text-num-lg text-ink-faint" aria-hidden>{currencySymbol()}</span>
          </div>
          {/* Почему кнопка неактивна — видно сразу, а не после попытки сохранить */}
          <p
            id="entry-amount-hint"
            className={`mt-1.5 text-caption ${amount.trim() !== '' && !valid ? 'text-danger' : 'text-ink-muted'}`}
          >
            {amount.trim() === ''
              ? 'Введите сумму, чтобы сохранить покупку'
              : !valid
                ? familyMin > 1
                  ? `Минимум ${formatMoney(familyMin)} — по 1 ${currencySymbol()} каждому`
                  : 'Сумма должна быть больше нуля'
                : ''}
          </p>
        </label>
      </div>

      {/* Семья: доля каждого выбирается нажатием на имя */}
      {familyMembers.length > 0 && (
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-caption text-ink-muted">С кем делим</span>
            <span className="text-caption text-ink-faint">поровну</span>
          </div>
          <div className="mt-1.5">
            <MemberChips members={familyMembers} selected={memberIds} onToggle={toggleMember} />
          </div>
          {familySplit && (
            <p className="mt-1.5 text-caption leading-[1.45] text-ink-muted">
              Ваша доля: <span className="tnum">{formatMoney(familySplit.myCents)}</span>
              {familySplit.shares.length > 0 && (
                <>
                  {' · '}
                  {familySplit.shares
                    .map((share) => {
                      const member = familyMembers.find((item) => item.id === share.memberId)
                      return `${member?.name ?? '—'} ${formatMoney(share.amountCents)}`
                    })
                    .join(' · ')}
                </>
              )}
            </p>
          )}
        </div>
      )}

      {/* Название покупки и вход в скан — одной строкой */}
      <div className="mt-3">
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="text-caption text-ink-muted">Название покупки</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 60))}
              placeholder="Молоко, обед, метро…"
              enterKeyHint="next"
              className="mt-1 min-h-[48px] w-full rounded-sm border border-line-input bg-base px-3 py-2.5 text-body outline-none placeholder:text-ink-faint focus:border-accent"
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
              className="grid size-[48px] shrink-0 place-items-center rounded-sm bg-surface-2 text-ink-muted active:opacity-80"
            >
              <Icon name="camera" size={20} />
            </button>
          )}
        </div>
      </div>

      {/* Категория */}
      <div className="mt-3">
        <p className="text-caption text-ink-muted">Категория</p>
        <div className="no-scrollbar -mx-1 mt-1.5 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {sortedCategories.map((c) => {
            const active = categoryId === c.id
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                aria-pressed={active}
                className={`relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-caption transition-colors ${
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
                  <Icon name={c.icon as IconName} size={16} />
                </span>
                <span className="relative">{c.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Группа: показываем, если покупка входит в группу */}
      {isEdit && entry?.groupId && groupTitle && (
        <div className="mt-3 flex items-center gap-2 rounded-sm bg-surface px-3.5 py-2.5">
          <Icon name="receipt" size={16} className="shrink-0 text-ink-muted" />
          <span className="min-w-0 flex-1 truncate text-caption text-ink-muted">
            В группе «{groupTitle}»
          </span>
          <button
            type="button"
            onClick={() => {
              void assignToGroup([entry.id], null)
              toast.show('Покупка убрана из группы')
              close()
            }}
            className="min-h-9 shrink-0 rounded-full px-3 text-caption text-ink-muted active:bg-surface-2"
          >
            Убрать из группы
          </button>
        </div>
      )}

      {/* Дата */}
      <div className="mb-3 mt-3">
        <p className="text-caption text-ink-muted">Дата</p>
        <div className="mt-1.5 flex gap-1.5">
          {[
            { label: 'Сегодня', value: todayISO() },
            { label: 'Вчера', value: addDays(todayISO(), -1) },
          ].map((d) => (
            <button
              key={d.label}
              type="button"
              onClick={() => setDate(d.value)}
              className={`min-h-11 rounded-full px-3.5 text-caption ${
                date === d.value ? 'bg-surface-2 font-medium text-ink' : 'text-ink-muted'
              }`}
            >
              {d.label}
            </button>
          ))}
          <label
            className={`flex min-h-11 items-center rounded-full border px-3 text-caption ${
              date !== todayISO() && date !== addDays(todayISO(), -1)
                ? 'border-line-input bg-surface-2 font-medium text-ink'
                : 'border-line-input bg-surface text-ink-muted'
            }`}
          >
            <input
              type="date"
              value={date}
              max={todayISO()}
              onChange={(e) => setDate(e.target.value || todayISO())}
              className="h-11 w-[132px] bg-transparent text-caption outline-none"
              aria-label="Другая дата"
            />
          </label>
        </div>
      </div>

      {isEdit && (
        <button
          type="button"
          onClick={remove}
          className="mb-3 mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-md text-small text-danger active:bg-surface-2"
        >
          <Icon name="trash" size={16} />
          Удалить покупку
        </button>
      )}
    </Sheet>
  )
}