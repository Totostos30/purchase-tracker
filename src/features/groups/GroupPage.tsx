import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { assignToGroup, dissolveGroup, updateGroup } from '@/db/repo'
import type { Entry } from '@/db/types'
import { editor } from '@/features/entries/editorStore'
import { EntryRow } from '@/features/history/EntryRow'
import { dayMonth, monthKey } from '@/lib/date'
import { groupByDay } from '@/lib/ledger'
import { formatMoney } from '@/lib/money'
import { countLabel } from '@/lib/plural'
import { navigate } from '@/lib/router'
import { Icon, type IconName } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

interface GroupPageProps {
  id: string | null
}

export function GroupPage({ id }: GroupPageProps) {
  const reduced = useReducedMotion()
  const group = useLiveQuery(async () => {
    if (!id) return null
    const found = await db.groups.get(id)
    return found ?? null
  }, [id])
  const entries = useLiveQuery(
    () => (id ? db.entries.where('groupId').equals(id).toArray() : Promise.resolve([] as Entry[])),
    [id],
    [] as Entry[],
  )
  const categories = useLiveQuery(() => db.categories.toArray(), [], [])
  const [renameOpen, setRenameOpen] = useState(false)
  const [title, setTitle] = useState('')

  const total = entries.reduce((sum, e) => sum + e.amountCents, 0)
  const days = useMemo(() => groupByDay(entries), [entries])
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  /** Убрать покупку из группы: сама покупка остаётся в истории */
  async function removeFromGroup(entry: Entry) {
    await assignToGroup([entry.id], null)
    toast.show('Покупка убрана из группы')
  }

  const breakdown = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of entries) {
      const key = e.categoryId ?? 'unknown'
      map.set(key, (map.get(key) ?? 0) + e.amountCents)
    }
    return [...map.entries()]
      .map(([categoryId, sum]) => ({ category: byId.get(categoryId), sum, key: categoryId }))
      .sort((a, b) => b.sum - a.sum)
  }, [entries, byId])

  if (!id) {
    return <p className="px-5 py-16 text-center text-[14px] text-ink-muted">Группа не выбрана.</p>
  }

  if (group === undefined) {
    return <p className="px-5 py-16 text-center text-[14px] text-ink-muted">Загрузка…</p>
  }

  if (group === null) {
    return (
      <div className="px-5 py-16 text-center">
        <p className="text-[15px]">Такой группы нет — возможно, её распустили.</p>
        <button
          type="button"
          onClick={() => navigate('/groups')}
          className="mt-4 min-h-11 rounded-full bg-surface-2 px-4 text-[14px]"
        >
          Ко всем группам
        </button>
      </div>
    )
  }

  const dates = [...new Set(entries.map((e) => e.date))].sort()
  const first = dates[0]
  const last = dates[dates.length - 1]
  const period =
    !first || !last
      ? ''
      : first === last
        ? dayMonth(first)
        : monthKey(first) === monthKey(last)
          ? `${dayMonth(first)} – ${last.slice(8, 10)} ${last.slice(5, 7) === first.slice(5, 7) ? '' : dayMonth(last)}`
          : `${dayMonth(first)} – ${dayMonth(last)}`

  return (
    <div className="pb-4">
      <div className="gutter">
        <motion.div
          className="rounded-[var(--r-lg)] bg-surface px-4 py-4"
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex items-start gap-3">
            <span
              className="grid size-12 shrink-0 place-items-center rounded-[14px] text-[24px]"
              style={{ background: `color-mix(in oklab, ${group.color ?? '#0d5f5c'} 16%, transparent)` }}
              aria-hidden
            >
              <Icon name={(group.icon ?? 'receipt') as IconName} size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold leading-snug tracking-[-0.01em]">{group.title}</h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                {countLabel(entries.length, 'покупка', 'покупки', 'покупок')}
                {period ? ` · ${period}` : ''}
              </p>
            </div>
          </div>

          <p className="tnum mt-3 text-[30px] leading-[34px] tracking-[-0.02em]">{formatMoney(total)}</p>

          {breakdown.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {breakdown.map((row) => (
                <span
                  key={row.key}
                  className="flex items-center gap-1.5 rounded-full bg-base px-2.5 py-1 text-[13px] text-ink-muted"
                >
                  <Icon name={(row.category?.icon ?? 'tag') as IconName} size={13} />
                  <span className="max-w-[120px] truncate">{row.category?.name ?? 'Без категории'}</span>
                  <span className="tnum text-ink">{formatMoney(row.sum, { compact: true })}</span>
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setTitle(group.title)
                setRenameOpen(true)
              }}
              className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-base text-[14px] text-ink-muted"
            >
              <Icon name="pencil" size={16} />
              Переименовать
            </button>
            <button
              type="button"
              onClick={async () => {
                await dissolveGroup(group.id)
                toast.show('Группа распущена, покупки остались')
                navigate('/groups')
              }}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-[14px] text-danger"
            >
              Распустить
            </button>
          </div>
        </motion.div>
      </div>

      {entries.length === 0 ? (
        <p className="gutter mt-6 text-[14px] text-ink-muted">
          В группе пока нет покупок. Выделите их в истории и нажмите «В группу».
        </p>
      ) : (
        days.map((day) => (
          <div key={day.date} className="mt-4">
            <div className="gutter flex items-baseline justify-between pb-1.5">
              <h3 className="text-[13px] text-ink-muted">{dayHeadingLocal(day.date)}</h3>
              <p className="tnum text-[13px] text-ink-faint">−{formatMoney(day.spentCents)}</p>
            </div>
            <ul className="divide-y divide-line/50">
              {day.entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  category={byId.get(entry.categoryId ?? '')}
                  onPress={(e) => editor.openEdit(e)}
                  action={
                    <button
                      type="button"
                      onClick={() => void removeFromGroup(entry)}
                      aria-label={`Убрать «${entry.title ?? 'покупку'}» из группы`}
                      className="min-h-9 rounded-full px-2.5 text-[13px] text-ink-muted active:bg-surface-2"
                    >
                      Убрать
                    </button>
                  }
                />
              ))}
            </ul>
          </div>
        ))
      )}

      <Sheet open={renameOpen} onClose={() => setRenameOpen(false)} title="Название группы">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 40))}
          className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3.5 py-3 text-[16px] outline-none focus:border-accent"
        />
        <button
          type="button"
          onClick={async () => {
            const next = title.trim()
            if (!next) return
            await updateGroup(group.id, { title: next })
            setRenameOpen(false)
            toast.show('Название обновлено')
          }}
          className="mt-4 w-full rounded-[var(--r-md)] bg-accent px-4 py-3.5 text-[16px] font-medium text-accent-ink"
        >
          Сохранить
        </button>
        <div className="h-2" />
      </Sheet>
    </div>
  )
}

function dayHeadingLocal(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}`
}
