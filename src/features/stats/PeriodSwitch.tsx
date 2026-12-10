import { motion, useReducedMotion } from 'motion/react'
import { PERIOD_OPTIONS, type PeriodId, type RangeId } from '@/features/stats/aggregate'
import { Icon } from '@/ui/Icon'

interface PeriodSwitchProps {
  value: RangeId
  onChange: (period: PeriodId) => void
  /** Открыть шит «свой диапазон» — четвёртая кнопка-календарь (только на статистике) */
  onCustom?: () => void
  /**
   * Экран, на котором стоит переключатель. Без своего layoutId «бегунок»
   * перелетает между экранами, где тоже показан период: «Деньги» живёт ниже
   * сегментов, «Статистика» — сверху, и плашка едет через весь переход.
   */
  scope: string
}

/**
 * Сегмент-контрол периода: три готовых отрезка и календарь для своего диапазона.
 * Это фильтр, а не вкладки: вместо role="tab" — кнопки с aria-pressed.
 * Высота 44px — палец попадает без прицеливания.
 */
export function PeriodSwitch({ value, onChange, onCustom, scope }: PeriodSwitchProps) {
  const reduced = useReducedMotion()
  const custom = value === 'custom'

  return (
    <div
      role="group"
      aria-label="Период"
      className="flex items-center gap-0.5 rounded-full bg-surface-2 p-0.5"
    >
      {PERIOD_OPTIONS.map((option) => {
        const active = !custom && option.id === value
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`relative flex h-11 flex-1 items-center justify-center rounded-full text-caption font-medium transition-colors duration-[var(--dur-out)] ${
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

      <button
        type="button"
        onClick={onCustom}
        aria-label="Свой диапазон"
        aria-pressed={custom}
        title="Свой диапазон"
        className={`relative grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-[var(--dur-out)] ${
          custom ? 'bg-surface text-ink' : 'text-ink-muted'
        } ${onCustom ? '' : 'hidden'}`}
      >
        <Icon name="calendar" size={18} />
        {custom && (
          <span
            className="absolute inset-0 rounded-full border border-line"
            aria-hidden
          />
        )}
      </button>
    </div>
  )
}
