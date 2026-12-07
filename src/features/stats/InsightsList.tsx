import type { Insight } from '@/features/stats/aggregate'

interface InsightsListProps {
  insights: Insight[]
}

/** Короткие утверждения из цифр: без «потрачено!» и без советов. */
export function InsightsList({ insights }: InsightsListProps) {
  if (insights.length === 0) return null

  return (
    <section className="mt-7" aria-labelledby="stats-insights">
      <h2 id="stats-insights" className="text-[13px] font-medium text-ink-muted">
        Наблюдения
      </h2>

      <ul className="mt-2 space-y-2">
        {insights.map((insight) => (
          <li key={insight.key} className="flex items-start gap-2.5 text-[14px] leading-snug text-ink">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent transition-transform duration-100 active:scale-[.97]" aria-hidden />
            <span>{insight.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
