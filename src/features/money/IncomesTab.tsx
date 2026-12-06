import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { entriesBetween } from '@/db/repo'
import type { Category, Entry } from '@/db/types'
import { IncomeSheet, type IncomeDraft } from '@/features/money/IncomeSheet'
import {
  Chip,
  EASE_ENTER,
  EmptyState,
  MoneySummary,
  PrimaryButton,
  plural,
} from '@/features/money/parts'
import { addDays, dayMonth, monthLabel, todayISO } from '@/lib/date'
import { formatMoney } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'

/** Окно списка доходов: два месяца, чтобы помесячная группировка была осмысленной */
const WINDOW_DAYS = 60

/** Шаблон «Повторить»: сумма уже известна, остальное подставляется */
interface IncomeTemplate {
  amountCents: number
  categoryId?: string
  place?: string
}

export function IncomesTab() {
  const today = todayISO()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [draft, setDraft] = useState<IncomeDraft | null>(null)

  const entries = useLiveQuery(
    () => entriesBetween(addDays(today, -(WINDOW_DAYS - 1)), today),
    [today],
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

  /** Быстрые шаблоны: три последних дохода, без повторов по сумме и источнику */
  const templates = useMemo<IncomeTemplate[]>(() => {
    const seen = new Set<string>()
    const drafts: IncomeTemplate[] = []
    for (const entry of incomes) {
      const key = `${entry.amountCents}|${entry.categoryId ?? ''}|${entry.place ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      drafts.push({
        amountCents: entry.amountCents,
        ...(entry.categoryId ? { categoryId: entry.categoryId } : {}),
        ...(entry.place ? { place: entry.place } : {}),
      })
      if (drafts.length === 3) break
    }
    return drafts
  }, [incomes])

  function openSheet(next: IncomeDraft | null) {
    setDraft(next)
    setSheetOpen(true)
  }

  const loaded = entries !== undefined

  return (
    <div className="pt-4">
      {!loaded ? null : incomes.length === 0 ? (
        <>
          <MoneySummary
            label="Доходы за 60 дней"
            value="0 ₽"
            valueClass="text-income"
            caption="Пока ни одного поступления"
          />
          <EmptyState
            title="Доходов нет"
            text="Добавьте стипендию или перевод от родителей — дальше сможете повторять их одним тапом."
            actionLabel="Добавить доход"
            onAction={() => openSheet(null)}
          />
        </>
      ) : (
        <>
          <MoneySummary
            label="Доходы за 60 дней"
            value={formatMoney(total, { sign: true })}
            valueClass="text-income"
            caption={`${incomes.length} ${plural(
              incomes.length,
              'поступление',
              'поступления',
              'поступлений',
            )} · последнее ${dayMonth(incomes[0]?.date ?? today)}`}
          />

          <div className="mt-4">
            <PrimaryButton onClick={() => openSheet(null)}>
              <Icon name="plus" size={18} />
              Добавить доход
            </PrimaryButton>
          </div>

          {templates.length > 0 && (
            <section className="mt-5" aria-label="Повторить прошлый доход">
              <h2 className="px-1 text-[13px] font-medium text-ink-muted">Повторить</h2>
              <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
                {templates.map((template, index) => (
                  <Chip
                    key={`${template.amountCents}-${template.place ?? template.categoryId ?? index}`}
                    onClick={() => openSheet(template)}
                  >
                    Повторить {formatMoney(template.amountCents)}
                  </Chip>
                ))}
              </div>
            </section>
          )}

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
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <IncomeSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        categories={incomeCategories}
        draft={draft}
      />
    </div>
  )
}

function IncomeRow({
  entry,
  category,
  index,
  last,
}: {
  entry: Entry
  category?: Category
  index: number
  last: boolean
}) {
  const reduced = useReducedMotion()
  const color = category?.color ?? '#4a7a7d'
  const title = entry.place?.trim() || category?.name || 'Доход'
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
      className={`flex items-center gap-3 py-2.5 ${last ? '' : 'border-b border-line/70'}`}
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
    </motion.li>
  )
}
