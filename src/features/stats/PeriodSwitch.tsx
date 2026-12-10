import { motion, useReducedMotion } from 'motion/react'
import { PERIOD_OPTIONS, type PeriodId } from '@/features/stats/aggregate'

interface PeriodSwitchProps {
  value: PeriodId
  onChange: (period: PeriodId) => void
  /**
   * Экран, на котором стоит переключатель. Без своего layoutId «бегунок»
   * перелетает между экранами, где тоже показан период: «Деньги» живёт ниже
   * сегментов, «Статистика» — сверху, и плашка едет через весь переход.
   */
  scope: string
}

/**
 * Сегмент-контрол периода: один «бегунок» на три положения, переезжает через layoutId.
 * Высота кнопки 44px — палец попадает без прицеливания.
 */
export function PeriodSwitch({ value, onChange, scope }: PeriodSwitchProps) {
  const reduced = useReducedMotion()

  return (
    <div
      role="tablist"
      aria-label="Период статистики"
      className="flex items-center gap-0.5 rounded-full bg-surface-2 p-0.5"
    >
      {PERIOD_OPTIONS.map((option) => {
        const active = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.id)}
            className={`relative flex h-11 flex-1 items-center justify-center rounded-full text-[13px] font-medium transition-colors duration-[var(--dur-out)] ${
              active ? 'text-ink' : 'text-ink-muted'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`period-runner-${scope}`}
                className="absolute inset-0 rounded-full border border-line bg-surface"
                transition={
                  reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34, mass: 0.9 }
                }
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
