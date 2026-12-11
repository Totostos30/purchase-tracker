import { useRef, type ReactNode } from 'react'
import type { Category, Entry } from '@/db/types'
import { selection, useSelectionStore } from '@/features/groups/selectionStore'
import { timeOf } from '@/lib/date'
import { formatAmount } from '@/lib/money'
import { currencySymbol } from '@/lib/currency'

interface EntryRowProps {
  entry: Entry
  category: Category | undefined
  onPress?: (entry: Entry) => void
  /** Подсветить строку: она только что сохранена */
  flash?: boolean
  /** Кнопка действия справа (например, «Убрать» из группы) */
  action?: ReactNode
}

/** Куда идут деньги для не-покупок: подпись и цвет */
function describeKind(entry: Entry): { className: string; sign: string } | null {
  switch (entry.kind) {
    case 'income':
      return { className: 'text-income', sign: '+' }
    case 'save_in':
    case 'save_out':
      return { className: 'text-savings', sign: entry.kind === 'save_in' ? '−' : '+' }
    case 'loan_out':
    case 'loan_out_back':
    case 'loan_in':
    case 'loan_in_repaid':
      return { className: 'text-debt', sign: entry.kind === 'loan_out' || entry.kind === 'loan_in_repaid' ? '−' : '+' }
    default:
      return null
  }
}

const LONG_PRESS_MS = 380

/**
 * Строка таблицы: время · что · сумма.
 * Долгое нажатие включает режим выбора покупок (для групп), обычный тап — правка.
 */
export function EntryRow({ entry, category, onPress, flash = false, action }: EntryRowProps) {
  const selectionActive = useSelectionStore((s) => s.active)
  const selected = useSelectionStore((s) => s.items.some((e) => e.id === entry.id))
  const timer = useRef<number | undefined>(undefined)
  const longPressed = useRef(false)

  const extra = describeKind(entry)
  const isExpense = entry.kind === 'expense'

  const title = entry.title ?? (isExpense ? 'Покупка' : (extra ? 'Операция' : 'Запись'))
  const subtitleParts: string[] = []
  if (category && isExpense) subtitleParts.push(category.name)
  if (entry.note) subtitleParts.push(entry.note)
  const subtitle = subtitleParts.join(' · ')

  function startLongPress() {
    if (selectionActive) return
    longPressed.current = false
    timer.current = window.setTimeout(() => {
      longPressed.current = true
      selection.start(entry)
      navigator.vibrate?.(12)
    }, LONG_PRESS_MS)
  }

  function cancelLongPress() {
    if (timer.current) window.clearTimeout(timer.current)
  }

  function handleClick() {
    if (longPressed.current) {
      longPressed.current = false
      return
    }
    if (selectionActive) selection.toggle(entry)
    else onPress?.(entry)
  }

  return (
    <li className={`cv-row relative ${selected ? 'bg-accent/10' : ''} ${flash ? 'pt-flash' : ''}`}>
      <button
        type="button"
        onClick={handleClick}
        onPointerDown={startLongPress}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onContextMenu={(e) => e.preventDefault()}
        aria-pressed={selectionActive ? selected : undefined}
        className={`grid w-full items-start gap-x-2.5 px-3.5 py-2.5 text-left active:bg-surface-2 ${action ? 'pr-[86px] ' : ''}${
          selectionActive
            ? 'grid-cols-[20px_44px_minmax(0,1fr)_auto]'
            : 'grid-cols-[48px_minmax(0,1fr)_auto]'
        }`}
      >
        {selectionActive && (
          <span
            className={`mt-[3px] grid size-5 place-items-center rounded-full border ${
              selected ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong'
            }`}
            aria-hidden
          >
            {selected && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        )}

        <span className="tnum pt-[3px] text-caption text-ink-faint">{timeOf(entry.createdAt)}</span>

        <span className="min-w-0">
          <span className="flex items-baseline gap-1.5">
            <span className="truncate text-body leading-snug text-ink">{title}</span>
          </span>
          {subtitle && (
            <span className="mt-0.5 line-clamp-2 block text-caption leading-snug text-ink-muted">
              {subtitle}
            </span>
          )}
        </span>

        <span className={`tnum whitespace-nowrap pt-[1px] text-body ${extra?.className ?? 'text-ink'}`}>
          {extra?.sign ?? '−'}
          {formatAmount(entry.amountCents)}
          <span className="ml-0.5 text-caption text-ink-faint">{currencySymbol()}</span>
        </span>
      </button>
      {action && (
        <span className="absolute inset-y-0 right-2 flex items-center">{action}</span>
      )}
    </li>
  )
}
