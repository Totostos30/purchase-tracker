import { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { assignToGroup, createGroup } from '@/db/repo'
import { db } from '@/db/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { CATEGORY_COLORS } from '@/features/categories/palette'
import { useSelectionStore } from '@/features/groups/selectionStore'
import { dayMonth } from '@/lib/date'
import { formatMoney } from '@/lib/money'
import { countLabel } from '@/lib/plural'
import { navigate } from '@/lib/router'
import type { Entry } from '@/db/types'
import { Icon, type IconName } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

const GROUP_ICONS = [
  'cooking-pot',
  'shopping-cart',
  'party-popper',
  'receipt',
  'bus',
  'house',
  'heart-pulse',
  'book-open',
  'gift',
  'clapperboard',
  'laptop',
  'pizza',
] as const

interface GroupCreateSheetProps {
  open: boolean
  onClose: () => void
  entries: Entry[]
}

/** Название по умолчанию: «Покупки · 4 декабря» — почти всегда подходит */
function suggestTitle(entries: Entry[]): string {
  if (entries.length === 0) return 'Группа'
  const dates = [...new Set(entries.map((e) => e.date))].sort()
  const first = dates[0]
  const last = dates[dates.length - 1]
  if (!first) return 'Группа'
  if (dates.length === 1 || first === last) return `Покупки · ${dayMonth(first)}`
  return `Покупки · ${dayMonth(first)} – ${dayMonth(last ?? first)}`
}

export function GroupCreateSheet({ open, onClose, entries }: GroupCreateSheetProps) {
  const reduced = useReducedMotion()
  const clear = useSelectionStore((s) => s.clear)
  const [title, setTitle] = useState('')
  const [icon, setIcon] = useState<IconName>(GROUP_ICONS[0]!)
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0])
  const [saving, setSaving] = useState(false)

  const total = entries.reduce((sum, e) => sum + e.amountCents, 0)
  const suggestion = useMemo(() => suggestTitle(entries), [entries])
  const groups = useLiveQuery(() => db.groups.orderBy('createdAt').reverse().toArray(), [], [])

  useEffect(() => {
    if (!open) return
    setTitle(suggestion)
    setIcon(GROUP_ICONS[0]!)
    setSaving(false)
  }, [open, suggestion])

  async function addToExisting(groupId: string, groupTitle: string) {
    if (saving) return
    setSaving(true)
    try {
      await assignToGroup(entries.map((e) => e.id), groupId)
      clear()
      onClose()
      toast.show(`Добавлено в «${groupTitle}»`, {
        label: 'Открыть',
        onClick: () => navigate(`/group?id=${groupId}`),
      })
    } finally {
      setSaving(false)
    }
  }

  async function save() {
    if (saving) return
    const name = title.trim() || suggestion
    setSaving(true)
    try {
      const id = await createGroup({
        title: name,
        icon,
        color,
        entryIds: entries.map((e) => e.id),
      })
      clear()
      onClose()
      toast.show(`Группа «${name}» создана`, {
        label: 'Открыть',
        onClick: () => navigate(`/group?id=${id}`),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Новая группа">
      <div className="flex items-center gap-3 rounded-[var(--r-md)] bg-surface-2 px-4 py-3">
        <motion.span
          className="grid size-11 place-items-center rounded-[12px]"
          style={{ background: `color-mix(in oklab, ${color} 16%, transparent)` }}
          animate={reduced ? undefined : { scale: [1, 1.1, 1] }}
          transition={{ duration: 0.26 }}
          key={`${icon}${color}`}
        >
          <Icon name={icon} size={22} />
        </motion.span>
        <div className="min-w-0">
          <p className="truncate text-[14px] text-ink-muted">
            {countLabel(entries.length, 'покупка', 'покупки', 'покупок')} на сумму
          </p>
          <p className="tnum text-[18px]">{formatMoney(total)}</p>
        </div>
      </div>

      {groups.length > 0 && (
        <div className="mt-4">
          <span className="text-[13px] text-ink-muted">Добавить в существующую</span>
          <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                disabled={saving}
                onClick={() => void addToExisting(group.id, group.title)}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[13px] text-ink disabled:opacity-50"
              >
                <Icon name={(group.icon ?? 'receipt') as IconName} size={14} />
                <span className="max-w-[150px] truncate">{group.title}</span>
              </button>
            ))}
          </div>
          <p className="mt-1 text-[12.5px] leading-[1.4] text-ink-faint">
            Или создайте новую группу ниже.
          </p>
        </div>
      )}

      <label className="mt-4 block">
        <span className="text-[13px] text-ink-muted">Название</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 40))}
          placeholder={suggestion}
          enterKeyHint="done"
          className="mt-1.5 w-full rounded-[var(--r-sm)] border border-line bg-base px-3.5 py-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
        />
      </label>

      <div className="mt-4">
        <span className="text-[13px] text-ink-muted">Значок</span>
        <div className="mt-1.5 grid grid-cols-6 gap-1.5">
          {GROUP_ICONS.map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => setIcon(choice)}
              aria-label={`Значок ${choice}`}
              aria-pressed={icon === choice}
              className={`grid aspect-square place-items-center rounded-[10px] ${
                icon === choice ? 'bg-accent/15 text-accent ring-1 ring-accent' : 'bg-surface-2 text-ink'
              }`}
            >
              <Icon name={choice} size={20} />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <span className="text-[13px] text-ink-muted">Цвет</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {CATEGORY_COLORS.slice(0, 8).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Цвет ${c}`}
              aria-pressed={color === c}
              className="grid size-9 place-items-center rounded-full"
              style={{ background: c }}
            >
              {color === c && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 pb-2">
        <button
          type="button"
          onClick={save}
          disabled={saving || entries.length === 0}
          className="w-full rounded-[var(--r-md)] bg-accent px-4 py-3.5 text-[16px] font-medium text-accent-ink disabled:opacity-40"
        >
          Создать группу
        </button>
        <p className="mt-2 text-center text-[13px] text-ink-faint">
          Дату можно изменить в любой момент — покупки останутся в истории.
        </p>
      </div>
    </Sheet>
  )
}
