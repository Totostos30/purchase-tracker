import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { Entry } from '@/db/types'
import type { CategorySlice } from '@/lib/ledger'
import { shortDate } from '@/features/stats/aggregate'
import { money } from '@/features/stats/format'
import { Icon, type IconName } from '@/ui/Icon'

interface DonutChartProps {
  slices: CategorySlice[]
  /** целые проценты, сумма = 100 (считаются один раз на весь экран) */
  percents: number[]
  totalCents: number
  /** покупки периода, новые сверху */
  expenses: Entry[]
  /** настоящие покупки групп: для раскрытия группы по датам */
  groupEntries?: Record<string, Entry[]>
}

const CENTER = 100
const RADIUS = 72
const STROKE = 20
const TAU = Math.PI * 2
/** Зазор между секторами, радианы: кольцо читается как набор долей, а не как сплошная лента */
const GAP = 0.014
const VISIBLE_ROWS = 12

function point(angle: number): { x: number; y: number } {
  // 0 — сверху по часовой стрелке: SVG повёрнут на −90°, поэтому считаем от «12 часов»
  return {
    x: CENTER + RADIUS * Math.sin(angle),
    y: CENTER - RADIUS * Math.cos(angle),
  }
}

function arcPath(a0: number, a1: number): string {
  const start = point(a0)
  const end = point(a1)
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${RADIUS} ${RADIUS} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

/**
 * Донат расходов: свои дуги на `path` + анимация `pathLength`, без чарт-библиотек.
 * Сектор и строка легенды — один и тот же выбор: тап раскрывает покупки категории.
 */
export function DonutChart({ slices, percents, totalCents, expenses, groupEntries }: DonutChartProps) {
  const reduced = useReducedMotion()
  const uid = useId()
  const [openId, setOpenId] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const byCategory = useMemo(() => {
    const map = new Map<string, Entry[]>()
    for (const entry of expenses) {
      const key = entry.categoryId ?? 'unknown'
      const list = map.get(key) ?? []
      list.push(entry)
      map.set(key, list)
    }
    // Группы раскрываем настоящими покупками: у каждой своя дата и сумма
    for (const [groupId, list] of Object.entries(groupEntries ?? {})) {
      map.set(`group-${groupId}`, list)
    }
    return map
  }, [expenses, groupEntries])

  /**
   * Что показать в центре: либо «Всего» с суммой, либо выбранный сектор.
   * Пока сектор выбран, надпись «Всего» и общая сумма скрыты — в центре только
   * название, сумма и процент этого блока.
   */
  const selected = useMemo(() => {
    if (!openId) return null
    const index = slices.findIndex((slice) => slice.categoryId === openId)
    if (index < 0) return null
    const slice = slices[index]
    if (!slice) return null
    return { slice, percent: percents[index] ?? 0 }
  }, [openId, slices, percents])

  // Снимаем выделение по клику мимо кольца и легенды
  useEffect(() => {
    if (!openId) return
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current
      if (!root) return
      if (event.target instanceof Node && root.contains(event.target)) return
      setOpenId(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [openId])

  const single = slices.length === 1
  const firstSlice = slices[0]

  const arcs = useMemo(() => {
    const total = slices.reduce((sum, slice) => sum + slice.totalCents, 0)
    let angle = 0
    return slices.map((slice) => {
      const sweep = total > 0 ? (slice.totalCents / total) * TAU : 0
      const gap = slices.length > 1 && sweep > GAP * 4 ? GAP : 0
      const a0 = angle + gap
      const a1 = angle + sweep - gap
      angle += sweep
      return { slice, d: a0 < a1 ? arcPath(a0, a1) : null }
    })
  }, [slices])

  const toggle = (id: string) => setOpenId((prev) => (prev === id ? null : id))

  return (
    <section className="mt-7" aria-labelledby="stats-donut">
      <h2 id="stats-donut" className="text-[13px] font-medium text-ink-muted">
        Куда уходят деньги
      </h2>

      {/* Скрытая подпись для скринридера: что сейчас в центре кольца */}
      <p className="sr-only" aria-live="polite">
        {selected
          ? `${selected.slice.name}: ${money(selected.slice.totalCents)}, ${selected.percent}%`
          : `Всего: ${money(totalCents)}`}
      </p>

      <div ref={rootRef}>
        <div className="relative mx-auto mt-3 aspect-square w-[276px]">
          <svg
            viewBox="0 0 200 200"
            className="size-full -rotate-90"
            aria-hidden
            focusable="false"
          >
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS}
              fill="none"
              stroke="var(--c-surface-2)"
              strokeWidth={STROKE}
            />

            {single && firstSlice ? (
              <motion.circle
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                stroke={firstSlice.color}
                strokeWidth={STROKE}
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.36, ease: [0.2, 0.8, 0.2, 1] }}
                onClick={() => toggle(firstSlice.categoryId)}
                className="cursor-pointer"
              />
            ) : (
              arcs.map(({ slice, d }, index) =>
                d ? (
                  <motion.path
                    key={slice.categoryId}
                    d={d}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={STROKE}
                    strokeLinecap="butt"
                    initial={reduced ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{
                      duration: 0.38,
                      ease: [0.22, 1, 0.36, 1],
                      delay: reduced ? 0 : index * 0.05,
                    }}
                    onClick={() => toggle(slice.categoryId)}
                    className="cursor-pointer transition-opacity duration-[var(--dur-out)]"
                    style={{ opacity: openId && openId !== slice.categoryId ? 0.34 : 1 }}
                  />
                ) : null,
              )
            )}
          </svg>

          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            {selected ? (
              // Тап по центру возвращает общую сумму
              <button
                type="button"
                onClick={() => setOpenId(null)}
                aria-label={`${selected.slice.name}: ${money(selected.slice.totalCents)}, ${selected.percent}%. Показать «Всего»`}
                className="pointer-events-auto grid max-w-[136px] justify-items-center gap-0.5 rounded-[var(--r-sm)] px-2 py-1.5 text-center transition-opacity active:opacity-70"
              >
                <span className="line-clamp-2 text-[12.5px] leading-[1.25] text-ink-muted">
                  {selected.slice.name}
                </span>
                <FitText
                  text={money(selected.slice.totalCents)}
                  max={22}
                  min={11}
                  limit={132}
                  className="tnum block whitespace-nowrap leading-tight text-ink"
                />
                <span className="tnum text-[12px] leading-none text-ink-faint">
                  {selected.percent}%
                </span>
              </button>
            ) : (
              <div className="px-2 text-center">
                <p className="text-[15px] leading-none text-ink-muted">Всего</p>
                <FitText
                  text={money(totalCents)}
                  max={27}
                  min={12}
                  limit={150}
                  className="tnum mt-1.5 block whitespace-nowrap leading-tight text-ink"
                />
              </div>
            )}
          </div>
        </div>

        <ul className="mt-4">
        {slices.map((slice, index) => {
          const open = openId === slice.categoryId
          const listId = `${uid}-${slice.categoryId}`
          const rows = byCategory.get(slice.categoryId) ?? []
          const visible = rows.slice(0, VISIBLE_ROWS)
          const rest = rows.length - visible.length

          return (
            <li key={slice.categoryId} className="border-b border-line/60 last:border-0">
              <button
                type="button"
                onClick={() => toggle(slice.categoryId)}
                aria-expanded={open}
                aria-controls={listId}
                className="flex min-h-11 w-full items-center gap-2 py-2 text-left"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: slice.color }}
                  aria-hidden
                />
                <span className="w-5 shrink-0 text-center text-[14px]" aria-hidden>
                  <Icon name={slice.icon as IconName} size={15} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{slice.name}</span>
                <span className="tnum shrink-0 whitespace-nowrap text-[14px] text-ink">
                  {money(slice.totalCents)}
                </span>
                <span className="tnum w-9 shrink-0 text-right text-[13px] text-ink-muted">
                  {percents[index] ?? 0}%
                </span>
                <Icon
                  name="chevron-right"
                  size={14}
                  className={`shrink-0 text-ink-faint transition-transform duration-[var(--dur-in)] ${
                    open ? 'rotate-90' : ''
                  }`}
                />
              </button>

              <AnimatePresence initial={false}>
                {open && (
                  <motion.ul
                    id={listId}
                    initial={reduced ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: reduced ? 0 : 0.18, ease: [0.2, 0.8, 0.2, 1] }}
                    className="mb-1 border-l border-line pl-3"
                  >
                    {visible.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-baseline gap-2 py-1.5 text-[13px] leading-snug"
                      >
                        <span className="min-w-0 flex-1 truncate text-ink-muted">
                          {entry.title || entry.note || 'Покупка'}
                        </span>
                        <span className="shrink-0 text-ink-faint">{shortDate(entry.date)}</span>
                        <span className="tnum shrink-0 whitespace-nowrap text-ink">
                          −{money(entry.amountCents)}
                        </span>
                      </li>
                    ))}
                    {rest > 0 && (
                      <li className="py-1.5 text-[13px] text-ink-muted">и ещё {rest}</li>
                    )}
                  </motion.ul>
                )}
              </AnimatePresence>
            </li>
          )
        })}
        </ul>
      </div>
    </section>
  )
}

/**
 * Сумма в центре доната: при больших числах шрифт уменьшается,
 * чтобы текст не наезжал на кольцо.
 */
function FitText({
  text,
  max,
  min,
  limit,
  className,
}: {
  text: string
  max: number
  min: number
  limit: number
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    let size = max
    element.style.fontSize = `${size}px`
    let guard = 0
    while (element.scrollWidth > limit && size > min && guard < 60) {
      size -= 1
      element.style.fontSize = `${size}px`
      guard += 1
    }
  }, [text, max, min, limit])

  return (
    <span ref={ref} className={className} style={{ fontSize: max }}>
      {text}
    </span>
  )
}