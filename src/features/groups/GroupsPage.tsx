import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { dayMonth } from '@/lib/date'
import { formatMoney } from '@/lib/money'
import { countLabel } from '@/lib/plural'
import { navigate } from '@/lib/router'
import { Icon, type IconName } from '@/ui/Icon'

/** Список групп: сколько покупок и на какую сумму внутри */
export function GroupsPage() {
  const reduced = useReducedMotion()
  const groups = useLiveQuery(() => db.groups.toArray())
  const entries = useLiveQuery(() => db.entries.toArray())

  const stats = new Map<string, { count: number; total: number; first?: string }>()
  for (const e of entries ?? []) {
    if (!e.groupId) continue
    const row = stats.get(e.groupId) ?? { count: 0, total: 0 }
    row.count += 1
    row.total += e.amountCents
    if (!row.first || e.date < row.first) row.first = e.date
    stats.set(e.groupId, row)
  }

  const sorted = [...(groups ?? [])].sort((a, b) => b.createdAt - a.createdAt)

  // Пока не пришли данные — скелетон, а не «групп пока нет»
  if (groups === undefined) {
    return (
      <div className="gutter space-y-2 pt-1" aria-hidden>
        {[68, 68, 68].map((h, i) => (
          <div key={i} className="animate-pulse rounded-[var(--r-md)] bg-surface-2" style={{ height: h }} />
        ))}
      </div>
    )
  }

  if (sorted.length === 0) {
    return (
      <div className="gutter pt-10">
        <div className="rounded-[var(--r-lg)] bg-surface px-5 py-7 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-surface-2 text-ink-faint" aria-hidden>
            <Icon name="receipt" size={24} />
          </span>
          <h2 className="mt-4 text-[17px] font-semibold">Групп пока нет</h2>
          <p className="mx-auto mt-1.5 max-w-[32ch] text-[14px] leading-[1.5] text-ink-muted">
            Выделите несколько покупок в истории долгим нажатием и нажмите «В группу» — например, всё,
            что ушло на готовку еды на неделю.
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-[14px] font-medium"
          >
            В историю
            <Icon name="chevron-right" size={15} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <ul className="gutter space-y-2">
      {sorted.map((group, i) => {
        const row = stats.get(group.id)
        return (
          <motion.li
            key={group.id}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduced ? 0 : Math.min(i * 0.04, 0.24), duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              type="button"
              onClick={() => navigate(`/group?id=${group.id}`)}
              className="flex w-full items-center gap-3 rounded-[var(--r-md)] bg-surface px-3.5 py-3 text-left active:bg-surface-2"
            >
              <span
                className="grid size-11 shrink-0 place-items-center rounded-[12px] text-[20px]"
                style={{ background: `color-mix(in oklab, ${group.color ?? '#0d5f5c'} 16%, transparent)` }}
                aria-hidden
              >
                <Icon name={(group.icon ?? 'receipt') as IconName} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px]">{group.title}</span>
                <span className="block text-[13px] text-ink-muted">
                  {row ? `${countLabel(row.count, 'покупка', 'покупки', 'покупок')} · ${row.first ? dayMonth(row.first) : ''}` : 'пока пусто'}
                </span>
              </span>
              <span className="tnum shrink-0 text-[16px]">{row ? formatMoney(row.total) : ''}</span>
              <Icon name="chevron-right" size={16} className="shrink-0 text-ink-faint" />
            </button>
          </motion.li>
        )
      })}
    </ul>
  )
}
