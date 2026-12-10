import { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { todayISO } from '@/lib/date'
import {
  periodLabel,
  statsRange,
  type CustomRange,
  type PeriodId,
  type RangeId,
} from '@/features/stats/aggregate'
import { BarsChart } from '@/features/stats/BarsChart'
import { DonutChart } from '@/features/stats/DonutChart'
import { KpiBlock } from '@/features/stats/KpiBlock'
import { PeriodSwitch } from '@/features/stats/PeriodSwitch'
import { RangeSheet } from '@/features/stats/RangeSheet'
import { TopBlocks } from '@/features/stats/TopBlocks'
import { useStatsData } from '@/features/stats/useStatsData'
import { useStats } from '@/features/stats/useStats'

/**
 * Экран «Статистика»: период (или свой диапазон), сравнение с прошлым шагом,
 * KPI, донат расходов, столбики и топы. Всё считается из `entries`.
 */
export function StatsPage() {
  const [period, setPeriod] = useState<RangeId>('month')
  const [customRange, setCustomRange] = useState<CustomRange | null>(null)
  const [rangeOpen, setRangeOpen] = useState(false)
  const today = todayISO()
  const { entries, receiptItems, categories, groups, loading } = useStatsData(
    period,
    customRange ?? undefined,
  )

  const label = useMemo(() => {
    if (period === 'custom' && customRange) {
      return periodLabel('custom', statsRange('custom', today, customRange))
    }
    return periodLabel(period, statsRange(period, today))
  }, [period, customRange, today])

  const statsInput = useMemo(
    () =>
      entries
        ? {
            period,
            today,
            entries,
            categories: categories ?? [],
            receiptItems: receiptItems ?? [],
            ...(groups ? { groups } : {}),
            ...(period === 'custom' && customRange ? { customRange } : {}),
          }
        : null,
    [entries, receiptItems, categories, groups, period, customRange, today],
  )

  const stats = useStats(statsInput, loading)

  return (
    <div className="px-4 pb-4">
      <PeriodSwitch
        value={period}
        onChange={(next) => setPeriod(next)}
        onCustom={() => setRangeOpen(true)}
        scope="stats"
      />

      <p className="mt-2 text-caption leading-none text-ink-muted">{label}</p>

      {!stats || loading ? (
        <StatsSkeleton />
      ) : !stats.hasData ? (
        <EmptyStats
          period={period}
          onChange={(next) => {
            setPeriod(next)
          }}
        />
      ) : (
        <>
          <KpiBlock stats={stats} />

          <DonutChart
            key={`donut-${period}-${customRange?.start ?? ''}-${customRange?.end ?? ''}`}
            slices={stats.slices}
            percents={stats.slicePercents}
            totalCents={stats.expenseCents}
            expenses={stats.expenses}
            groupEntries={stats.groupEntries}
          />

          <BarsChart
            key={`bars-${period}-${customRange?.start ?? ''}-${customRange?.end ?? ''}`}
            title={stats.bucketUnit === 'month' ? 'По месяцам' : 'По дням'}
            buckets={stats.buckets}
          />

          <TopBlocks stats={stats} />
        </>
      )}

      <RangeSheet
        open={rangeOpen}
        onClose={() => setRangeOpen(false)}
        value={customRange}
        onApply={(range) => {
          setCustomRange(range)
          setPeriod('custom')
          setRangeOpen(false)
        }}
      />
    </div>
  )
}

function StatsSkeleton() {
  return (
    <div className="mt-5 space-y-3" aria-hidden>
      <div className="h-[68px] animate-pulse rounded-md bg-surface-2" />
      <div className="h-[132px] animate-pulse rounded-md bg-surface-2" />
      <div className="h-[236px] animate-pulse rounded-md bg-surface-2" />
    </div>
  )
}

function EmptyStats({
  period,
  onChange,
}: {
  period: RangeId
  onChange: (period: PeriodId) => void
}) {
  const reduced = useReducedMotion()

  return (
    <motion.div
      className="mt-5 rounded-md bg-surface px-5 py-7"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <h2 className="text-title font-semibold text-ink">Мало данных</h2>
      <p className="mt-1.5 max-w-[32ch] text-small leading-[1.5] text-ink-muted">
        Добавьте пару покупок, и здесь появится картина расходов.
      </p>

      {period !== 'month' && (
        <button
          type="button"
          onClick={() => onChange('month')}
          className="mt-4 inline-flex min-h-11 items-center rounded-full bg-surface-2 px-4 text-small font-medium text-ink"
        >
          Показать за месяц
        </button>
      )}
    </motion.div>
  )
}
