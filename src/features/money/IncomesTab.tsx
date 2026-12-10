import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { entriesBetween } from '@/db/repo'
import type { Category, Entry } from '@/db/types'
import { IncomeSheet, type IncomeDraft } from '@/features/money/IncomeSheet'
import {
  EASE_ENTER,
  EmptyState,
  MoneySummary,
  PrimaryButton,
  plural,
} from '@/features/money/parts'
import { dayMonth, monthLabel, todayISO } from '@/lib/date'
import { periodRange, type PeriodId } from '@/features/stats/aggregate'
import { PeriodSwitch } from '@/features/stats/PeriodSwitch'
import { formatMoney } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'

export function IncomesTab() {
  const today = todayISO()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [draft, setDraft] = useState<IncomeDraft | null>(null)
  /** Какой доход правим: null — форма создания */
  const [editing, setEditing] = useState<Entry | null>(null)

  /** Период как в статистике: неделя, месяц или год */
  const [period, setPeriod] = useState<PeriodId>('month')
  const range = useMemo(() => periodRange(period, today), [period, today])

  const entries = useLiveQuery(
    () => entriesBetween(range.start, range.end),
    [range.start, range.end],
  )
  const categories = useLiveQuery(() => db.categories.toArray(), [])

  const list = useMemo<Category[]>(() => categories ?? [], [categories])
  const byId = useMemo(() => new Map(list.map((c) => [c.id, c])), [list])

  const incomeCategories = useMemo(
    () =>
      list
        .filter((c) => c.kind === 'income' && c.archived === 0)
        .sort((a, b) => a.sort - b.sort),
    [list],
  )

  const incomes = useMemo(() => (entries ?? []).filter((e) => e.kind === 'income'), [entries])

  const total = useMemo(
    () => incomes.reduce((sum, entry) => sum + entry.amountCents, 0),
    [incomes],
  )

  /** Помесячные группы: новые месяцы сверху, внутри — новые записи сверху */
  const months = useMemo(() => {
    const grouped = new Map<string, Entry[]>()
    for (const entry of incomes) {
      const key = entry.date.slice(0, 7)
      const bucket = grouped.get(key)
      if (bucket) bucket.push(entry)
      else grouped.set(key, [entry])
    }

    return [...grouped.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([key, bucket]) => {
        const sorted = [...bucket].sort((a, b) =>
          a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt,
        )
        return {
          key,
          label: monthLabel(`${key}-01`),
          entries: sorted,
          totalCents: sorted.reduce((sum, entry) => sum + entry.amountCents, 0),
        }
      })
  }, [incomes])

  function openSheet(next: IncomeDraft | null) {
    setEditing(null)
    setDraft(next)
    setSheetOpen(true)
  }

  /** Тап по доходу: правим сумму, категорию, дату и название */
  function openEdit(entry: Entry) {
    setDraft(null)
    setEditing(entry)
    setSheetOpen(true)
  }

  function closeSheet() {
    setSheetOpen(false)
    setEditing(null)
    setDraft(null)
  }

  const loaded = entries !== undefined
  const periodTitle =
    period === 'week' ? 'Доходы за неделю' : period === 'year' ? 'Доходы за год' : 'Доходы за месяц'

  return (
    <div className="pt-2">
      <PeriodSwitch value={period} onChange={setPeriod} scope="incomes" />
      {!loaded ? null : incomes.length === 0 ? (
        <>
          <div className="mt-2">
            <MoneySummary
              label={periodTitle}
              value="0 ₽"
              valueClass="text-income"
              caption="Пока ни одного поступления"
              valueGap="mt-2"
            />
          </div>
          <EmptyState
            title="Доходов нет"
            text="Добавьте стипендию или перевод от родителей — дальше сможете повторять их одним тапом."
            actionLabel="Добавить доход"
            onAction={() => openSheet(null)}
          />
        </>
      ) : (
        <>
          <div className="mt-2">
            <MoneySummary
              label={periodTitle}
              value={formatMoney(total, { sign: true })}
              valueClass="text-income"
              valueGap="mt-2"
              caption={`${incomes.length} ${plural(
                incomes.length,
                'поступление',
                'поступления',
                'поступлений',
              )} · последнее ${dayMonth(incomes[0]?.date ?? today)}`}
            />
          </div>

          <div className="mt-4">
            <PrimaryButton onClick={() => openSheet(null)}>
              <Icon name="plus" size={18} />
              Добавить доход
            </PrimaryButton>
          </div>


          {months.map((month) => (
            <section key={month.key} className="mt-5" aria-label={month.label}>
              <div className="flex items-baseline justify-between gap-3 px-1 pb-1">
                <h2 className="text-[13px] font-medium capitalize text-ink-muted">{month.label}</h2>
                <p className="tnum text-[13px] text-ink-muted">
                  {formatMoney(month.totalCents, { sign: true })}
                </p>
              </div>
              <ul>
                {month.entries.map((entry, index) => (
                  <IncomeRow
                    key={entry.id}
                    entry={entry}
                    category={entry.categoryId ? byId.get(entry.categoryId) : undefined}
                    index={index}
                    last={index === month.entries.length - 1}
                    onPress={() => openEdit(entry)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <IncomeSheet
        open={sheetOpen}
        onClose={closeSheet}
        categories={incomeCategories}
        draft={draft}
        entry={editing}
      />
    </div>
  )
}

function IncomeRow({
  entry,
  category,
  index,
  last,
  onPress,
}: {
  entry: Entry
  category?: Category
  index: number
  last: boolean
  onPress: () => void
}) {
  const reduced = useReducedMotion()
  const color = category?.color ?? '#4a7a7d'
  const title = entry.title?.trim() || category?.name || 'Доход'
  const meta = [
    title === category?.name ? undefined : category?.name,
    dayMonth(entry.date),
    entry.note,
  ].filter((part): part is string => Boolean(part))

  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? { duration: 0 }
          : { duration: 0.3, delay: Math.min(index, 5) * 0.04, ease: EASE_ENTER }
      }
      className={last ? '' : 'border-b border-line/70'}
    >
      <button
        type="button"
        onClick={onPress}
        aria-label={`Изменить доход «${title}»`}
        className="flex w-full items-center gap-3 py-2.5 text-left active:opacity-80"
      >
        <span
          className="grid size-9 shrink-0 place-items-center rounded-[10px] text-[17px]"
          style={{ background: `color-mix(in oklab, ${color} 16%, transparent)` }}
          aria-hidden
        >
          <Icon name={(category?.icon ?? 'money') as IconName} size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] leading-6">{title}</span>
          <span className="block truncate text-[13px] leading-[18px] text-ink-muted">
            {meta.join(' · ')}
          </span>
        </span>
        <span className="tnum shrink-0 whitespace-nowrap text-[16px] leading-[22px] text-income">
          {formatMoney(entry.amountCents, { sign: true })}
        </span>
      </button>
    </motion.li>
  )
}
