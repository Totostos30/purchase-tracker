import type { KeyboardEvent, ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { currencySymbol } from '@/lib/currency'
import { AnimatedAmount } from '@/ui/AnimatedAmount'

/**
 * Общие детали экрана «Деньги»: сегмент-контрол, крупная сумма, прогресс,
 * чипы и кнопки. Цвета и размеры — только из tokens.css, движение — по §6
 * DESIGN_SYSTEM.md.
 */

/** Пружины из §6.1: UI-элементы и прогресс (без перелёта) */
export const SPRING_UI = { type: 'spring', stiffness: 460, damping: 34, mass: 0.9 } as const
export const SPRING_PROGRESS = { type: 'spring', stiffness: 220, damping: 30 } as const
/** --ease-enter: вход списка и карточек */
export const EASE_ENTER: [number, number, number, number] = [0.22, 1, 0.36, 1]

export type MoneyTab = 'incomes' | 'savings' | 'debts' | 'regulars'

export const MONEY_TABS: readonly { id: MoneyTab; label: string }[] = [
  { id: 'incomes', label: 'Доходы' },
  { id: 'savings', label: 'Накопления' },
  { id: 'debts', label: 'Долги' },
  { id: 'regulars', label: 'Регулярные' },
]

/** Поле ввода: 52px, 16px — иначе WebView зумит при фокусе */
export const INPUT_CLASS =
  'mt-1.5 min-h-[52px] w-full rounded-sm border border-line-input bg-surface px-3.5 py-3 text-body outline-none placeholder:text-ink-faint focus:border-accent'

export const LABEL_CLASS = 'block text-caption font-medium text-ink-muted'

/* ------------------------------- Сегменты ------------------------------- */

export function SegmentSwitcher({
  value,
  onChange,
}: {
  value: MoneyTab
  onChange: (tab: MoneyTab) => void
}) {
  const reduced = useReducedMotion()

  /** Стрелки по правилам вкладок: Tab выходит из группы, стрелки переключают */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End']
    if (!keys.includes(event.key)) return
    event.preventDefault()
    const index = MONEY_TABS.findIndex((tab) => tab.id === value)
    let next = index < 0 ? 0 : index
    if (event.key === 'ArrowRight') next = (index + 1) % MONEY_TABS.length
    if (event.key === 'ArrowLeft') next = (index - 1 + MONEY_TABS.length) % MONEY_TABS.length
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = MONEY_TABS.length - 1
    const target = MONEY_TABS[next] ?? MONEY_TABS[0]
    if (!target) return
    onChange(target.id)
    requestAnimationFrame(() => document.getElementById(`money-tab-${target.id}`)?.focus())
  }

  return (
    <div
      role="tablist"
      aria-label="Раздел денег"
      onKeyDown={onKeyDown}
      className="flex gap-1 rounded-full bg-surface-2 p-1"
    >
      {MONEY_TABS.map((tab) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`money-tab-${tab.id}`}
            aria-selected={active}
            aria-controls={`money-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className="relative flex min-h-11 flex-1 items-center justify-center rounded-full px-1.5 text-caption font-medium"
          >
            {active && (
              <motion.span
                layoutId="money-segment"
                className="absolute inset-0 rounded-full border border-line bg-surface"
                transition={reduced ? { duration: 0 } : SPRING_UI}
              />
            )}
            <span className={`relative whitespace-nowrap ${active ? 'text-ink' : 'text-ink-muted'}`}>
              {tab.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* -------------------------------- Суммы --------------------------------- */

/** Главная цифра сегмента: 30px на 360, 34px на 430 (шкала §4.2) */
export function MoneySummary({
  label,
  value,
  valueClass = 'text-ink',
  caption,
  /** Отступ от подписи к сумме: в «Доходах» он равен отступу сверху */
  valueGap = 'mt-1',
}: {
  label: string
  value: string
  valueClass?: string
  caption?: ReactNode
  valueGap?: string
}) {
  return (
    <div>
      <p className="text-caption text-ink-muted">{label}</p>
      <p
        className={`tnum ${valueGap} text-[clamp(30px,8.5vw,34px)] leading-[1.12] tracking-[-0.02em] ${valueClass}`}
      >
        <AnimatedAmount value={value}>{value}</AnimatedAmount>
      </p>
      {caption ? (
        <p className="mt-1 text-caption leading-[18px] text-ink-muted">{caption}</p>
      ) : null}
    </div>
  )
}

/* ------------------------------- Прогресс ------------------------------- */

/** Трек 6px, заливка через scaleX; пружина один раз при появлении */
export function ProgressBar({
  value,
  color,
  label,
}: {
  /** доля 0..1 */
  value: number
  color: string
  label: string
}) {
  const reduced = useReducedMotion()
  const ratio = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
    >
      <motion.span
        className="block h-full origin-left rounded-full"
        style={{ background: color }}
        initial={reduced ? false : { scaleX: 0 }}
        animate={{ scaleX: ratio }}
        transition={reduced ? { duration: 0 } : { ...SPRING_PROGRESS, delay: 0.06 }}
      />
    </div>
  )
}

/* -------------------------------- Чипы ---------------------------------- */

export function Chip({
  active,
  onClick,
  children,
}: {
  /** undefined — не переключатель, а действие */
  active?: boolean
  onClick: () => void
  children: ReactNode
}) {
  const pressed = Boolean(active)
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active === undefined ? undefined : active}
      className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-caption transition-colors duration-150 ease-out ${
        pressed
          ? 'border-ink bg-ink font-medium text-ink-inverse'
          : 'border-line bg-surface text-ink-muted active:bg-surface-2'
      }`}
    >
      {children}
    </button>
  )
}

/* ------------------------------- Кнопки --------------------------------- */

export function PrimaryButton({
  onClick,
  disabled,
  children,
  className = '',
}: {
  onClick: () => void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-12 w-full items-center justify-center gap-1.5 rounded-md bg-accent px-4 text-body font-medium text-accent-ink transition-transform duration-100 ease-out active:scale-[.98] transition-[transform,background-color] duration-100 active:scale-[.985] disabled:bg-surface-2 disabled:text-ink-faint ${className}`}
    >
      {children}
    </button>
  )
}

export function SecondaryButton({
  onClick,
  disabled,
  children,
  className = '',
}: {
  onClick: () => void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-sm border border-line-strong px-3 text-small font-medium text-ink transition-colors active:bg-surface-2 disabled:text-ink-faint ${className}`}
    >
      {children}
    </button>
  )
}

/* -------------------------------- Поля ---------------------------------- */

/** Поле суммы: 64px, digits крупно, суффикс ₽ */
export function AmountField({
  value,
  onChange,
  autoFocus,
  invalid,
  describedBy,
}: {
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
  invalid?: boolean
  describedBy?: string
}) {
  return (
    <div
      className={`mt-1 flex min-h-16 items-center gap-2 border-b-2 pb-2 ${
        invalid ? 'border-danger' : 'border-line-input focus-within:border-accent'
      }`}
    >
      <label htmlFor="money-amount" className="sr-only">
        Сумма
      </label>
      <input
        id="money-amount"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder="0"
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="tnum min-w-0 flex-1 bg-transparent text-display-lg leading-[38px] tracking-[-0.02em] outline-none placeholder:text-ink-faint"
      />
      <span className="tnum shrink-0 text-num-lg text-ink-muted">{currencySymbol()}</span>
    </div>
  )
}

export function ErrorText({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p
      id={id}
      role="alert"
      className="mt-2 flex items-start gap-1.5 text-caption leading-[18px] text-danger"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        className="mt-[1px] shrink-0"
        aria-hidden
      >
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 8v5.5M12 16.5v.2" />
      </svg>
      <span>{children}</span>
    </p>
  )
}

/* ------------------------------ Пустоты --------------------------------- */

export function EmptyState({
  title,
  text,
  actionLabel,
  onAction,
}: {
  title: string
  text: string
  actionLabel: string
  onAction: () => void
}) {
  const reduced = useReducedMotion()

  return (
    <motion.div
      className="mt-4 rounded-lg bg-surface px-5 py-7 text-center"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.36, ease: EASE_ENTER }}
    >
      <ReceiptMotif />
      <h2 className="mt-3 text-title font-semibold">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-[32ch] text-small leading-[1.5] text-ink-muted">{text}</p>
      <div className="mt-5">
        <PrimaryButton onClick={onAction}>{actionLabel}</PrimaryButton>
      </div>
    </motion.div>
  )
}

/** Единственный допустимый мотив пустоты: оторванная лента чека, 40px, в line */
function ReceiptMotif() {
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
      className="mx-auto text-line"
      aria-hidden
    >
      <path d="M11 5.5h18v29l-4.5-3-4.5 3-4.5-3-4.5 3v-29Z" />
      <path d="M15.5 13h9M15.5 18h9M15.5 23h5.5" />
    </svg>
  )
}

/* ------------------------------ Служебное ------------------------------- */

/** «1 запись, 2 записи, 5 записей» */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last === 1) return one
  if (last >= 2 && last <= 4) return few
  return many
}
