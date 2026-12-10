import { useEffect, useState } from 'react'
import { Sheet } from '@/ui/Sheet'
import { ErrorText } from '@/features/money/parts'
import { CUSTOM_MAX_DAYS, type CustomRange } from '@/features/stats/aggregate'
import { addDays, dayMonth, daysBetween, todayISO } from '@/lib/date'

interface RangeSheetProps {
  open: boolean
  onClose: () => void
  value: CustomRange | null
  onApply: (range: CustomRange) => void
}

const PRESETS = [
  { label: '7 дней', days: 7 },
  { label: '30 дней', days: 30 },
  { label: '90 дней', days: 90 },
]

/**
 * Свой диапазон дат для статистики. Открывается календарём в баре периода:
 * две даты, быстрые пресеты и проверка длины отрезка.
 */
export function RangeSheet({ open, onClose, value, onApply }: RangeSheetProps) {
  const today = todayISO()
  const [start, setStart] = useState(value?.start ?? addDays(today, -29))
  const [end, setEnd] = useState(value?.end ?? today)

  useEffect(() => {
    if (!open) return
    setStart(value?.start ?? addDays(today, -29))
    setEnd(value?.end ?? today)
  }, [open, value, today])

  const length = daysBetween(start, end) + 1
  const problem =
    start > end
      ? 'Начало позже конца — поменяйте даты местами'
      : end > today
        ? 'Дата не может быть в будущем'
        : length > CUSTOM_MAX_DAYS
          ? `Слишком длинный отрезок: до ${CUSTOM_MAX_DAYS} дней`
          : null

  function applyPreset(days: number) {
    setEnd(today)
    setStart(addDays(today, -(days - 1)))
  }

  return (
    <Sheet open={open} onClose={onClose} title="Свой диапазон">
      <div className="pb-3">
        <p className="text-caption leading-[1.45] text-ink-muted">
          Покажем статистику за выбранные даты и сравним с таким же отрезком до них.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-caption text-ink-muted">С</span>
            <input
              type="date"
              value={start}
              max={today}
              onChange={(event) => setStart(event.target.value || start)}
              className="mt-1 min-h-11 w-full rounded-sm border border-line-input bg-surface px-3 text-body outline-none focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="text-caption text-ink-muted">По</span>
            <input
              type="date"
              value={end}
              max={today}
              onChange={(event) => setEnd(event.target.value || end)}
              className="mt-1 min-h-11 w-full rounded-sm border border-line-input bg-surface px-3 text-body outline-none focus:border-accent"
            />
          </label>
        </div>

        <p className="mt-2 text-caption text-ink-faint">
          {length > 0 ? `${length} дн. · ${dayMonth(start)} – ${dayMonth(end)}` : 'Выберите даты'}
        </p>

        {problem && <ErrorText>{problem}</ErrorText>}

        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.days}
              type="button"
              onClick={() => applyPreset(preset.days)}
              className="min-h-11 rounded-full bg-surface-2 px-3.5 text-caption text-ink active:opacity-80"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            disabled={Boolean(problem)}
            onClick={() => {
              if (problem) return
              onApply({ start, end })
            }}
            className="flex min-h-12 w-full items-center justify-center rounded-md bg-accent px-4 text-body font-medium text-accent-ink active:scale-[.985] disabled:bg-surface-2 disabled:text-ink-faint"
          >
            Показать за период
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-11 w-full items-center justify-center rounded-sm border border-line-strong px-3 text-small font-medium text-ink active:bg-surface-2"
          >
            Отмена
          </button>
        </div>
      </div>
    </Sheet>
  )
}
