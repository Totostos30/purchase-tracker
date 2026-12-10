import { useState, type PointerEvent as ReactPointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { Bucket } from '@/features/stats/aggregate'
import { money } from '@/features/stats/format'

interface BarsChartProps {
  title: string
  buckets: Bucket[]
}

/** Высота области столбиков в пикселях — ровно столько, сколько в спеке (96). */
const HEIGHT = 96

/**
 * Столбики расхода по дням (неделя, месяц) или по месяцам (год).
 * Подписи — только по краям, без осей и сетки. Тап или проезд пальцем
 * выбирает столбик, подпись «4 дек · 780 ₽» живёт над графиком.
 */
export function BarsChart({ title, buckets }: BarsChartProps) {
  const reduced = useReducedMotion()
  const [picked, setPicked] = useState<number | null>(null)

  const count = buckets.length
  const max = buckets.reduce((top, bucket) => Math.max(top, bucket.spentCents), 0)

  let peakIndex = -1
  buckets.forEach((bucket, index) => {
    if (bucket.spentCents <= 0) return
    const best = peakIndex >= 0 ? (buckets[peakIndex]?.spentCents ?? 0) : 0
    if (peakIndex < 0 || bucket.spentCents > best) peakIndex = index
  })

  const activeIndex = picked ?? (peakIndex >= 0 ? peakIndex : null)
  const active = activeIndex !== null ? buckets[activeIndex] : undefined

  const slot = count > 0 ? 100 / count : 0
  const gap = count > 16 ? 0.6 : Math.min(2.4, slot * 0.28)
  const barWidth = Math.max(slot - gap, slot * 0.35)

  const pick = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (count === 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = (event.clientX - rect.left) / rect.width
    const index = Math.min(count - 1, Math.max(0, Math.floor(ratio * count)))
    setPicked(index)
  }

  const ariaLabel = active
    ? `${title}. ${active.label}: ${money(active.spentCents)}. Столбиков: ${count}.`
    : `${title}. Нет трат.`

  return (
    <section className="mt-7" aria-labelledby="stats-bars">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="stats-bars" className="text-caption font-medium text-ink-muted">
          {title}
        </h2>
        {active ? (
          <p aria-live="polite" className="text-caption leading-none">
            <span className="text-ink-muted">{active.label} · </span>
            <span className="tnum text-ink">{money(active.spentCents)}</span>
          </p>
        ) : (
          <p className="text-caption leading-none text-ink-muted">Нет трат</p>
        )}
      </div>

      <svg
        role="img"
        aria-label={ariaLabel}
        width="100%"
        height={HEIGHT}
        className="mt-2 block touch-pan-y"
        onPointerDown={pick}
        onPointerMove={(event) => {
          if (event.buttons === 1) pick(event)
        }}
      >
        {/* Прозрачный слой на всю площадь: тап по пустому месту тоже выбирает столбик */}
        <rect width="100%" height="100%" fill="none" pointerEvents="all" aria-hidden />

        <line x1="0" y1={HEIGHT} x2="100%" y2={HEIGHT} stroke="var(--c-line)" strokeWidth="1" />

        {buckets.map((bucket, index) => {
          if (bucket.spentCents <= 0 || max <= 0) return null
          const height = Math.max(2, (bucket.spentCents / max) * HEIGHT)
          const selected = index === activeIndex

          return (
            <motion.rect
              key={bucket.key}
              x={`${index * slot + gap / 2}%`}
              y={HEIGHT - height}
              width={`${barWidth}%`}
              height={height}
              rx="2"
              fill="var(--c-expense)"
              fillOpacity={selected ? 1 : 0.42}
              initial={reduced ? false : { opacity: 0, scaleY: 0 }}
              animate={{ opacity: 1, scaleY: 1 }}
              transition={{
                duration: 0.36,
                ease: [0.22, 1, 0.36, 1],
                delay: reduced ? 0 : Math.min(index * 0.012, 0.18),
              }}
              style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}
            />
          )
        })}
      </svg>

      <div className="mt-1 flex justify-between text-caption text-ink-muted">
        <span>{buckets[0]?.edge ?? ''}</span>
        <span>{buckets[count - 1]?.edge ?? ''}</span>
      </div>
    </section>
  )
}
