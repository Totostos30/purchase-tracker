import { deltaPhrase, plural, type Delta, type Stats } from '@/features/stats/aggregate'
import { money, signedMoney } from '@/features/stats/format'
import { AnimatedAmount } from '@/ui/AnimatedAmount'

interface KpiBlockProps {
  stats: Stats
}

/**
 * Сравнение с предыдущим периодом и KPI-сетка 2×2.
 * Доход и расход подписаны цветом и знаком, сальдо — единственная «итоговая» цифра.
 */
export function KpiBlock({ stats }: KpiBlockProps) {
  return (
    <>
      <section className="mt-6" aria-labelledby="stats-compare">
        <h2 id="stats-compare" className="text-caption font-medium text-ink-muted">
          Сравнение с прошлым периодом
        </h2>

        <ul className="mt-2 overflow-hidden rounded-md bg-surface">
          <CompareRow
            label="Расходы"
            delta={stats.expenseDelta}
            phrase={stats.comparisonPhrase}
            noun="покупок"
            tone="expense"
          />
          <CompareRow
            label="Доходы"
            delta={stats.incomeDelta}
            phrase={stats.comparisonPhrase}
            noun="доходов"
            tone="income"
          />
        </ul>
      </section>

      <section className="mt-4" aria-label="Главные показатели">
        <div className="grid grid-cols-2 overflow-hidden rounded-md bg-surface">
          <Cell
            label="Доход"
            value={signedMoney(stats.incomeCents, stats.incomeCents > 0 ? 'plus' : 'auto')}
            tone="income"
            className="border-b border-r border-line/60"
          />
          <Cell
            label="Расход"
            value={stats.expenseCents > 0 ? signedMoney(stats.expenseCents, 'minus') : money(0)}
            tone="expense"
            className="border-b border-line/60"
          />
          <Cell
            label="Сальдо"
            value={signedMoney(stats.saldoCents)}
            tone={stats.saldoCents >= 0 ? 'income' : 'expense'}
            className="border-r border-line/60"
          />
          <Cell label="Средний чек" value={money(stats.avgCheckCents)} />
        </div>
        <p className="mt-2 text-caption leading-snug text-ink-muted">
          {stats.purchaseCount > 0
            ? `${stats.purchaseCount} ${plural(stats.purchaseCount, 'покупка', 'покупки', 'покупок')} за период`
            : 'Покупок за период нет'}
        </p>
      </section>
    </>
  )
}

function CompareRow({
  label,
  delta,
  phrase,
  noun,
  tone,
}: {
  label: string
  delta: Delta
  phrase: string
  noun: string
  tone: 'expense' | 'income'
}) {
  const direction = deltaPhrase(delta)

  let subtitle: string
  if (delta.pct === null) {
    subtitle = `${phrase} не было ${noun}`
  } else if (direction?.includes('столько же')) {
    subtitle = `${direction}, сколько ${phrase}`
  } else {
    subtitle = `${direction}, чем ${phrase}`
  }

  return (
    <li className="flex items-start justify-between gap-3 border-b border-line/60 px-4 py-3 last:border-0">
      <div className="min-w-0">
        <p className="text-small text-ink">{label}</p>
        <p className="mt-0.5 text-caption leading-snug text-ink-muted">{subtitle}</p>
      </div>
      <p
        className={`tnum shrink-0 whitespace-nowrap pt-0.5 text-small ${
          tone === 'expense' ? 'text-expense' : 'text-income'
        }`}
      >
        {signedMoney(delta.diffCents)}
      </p>
    </li>
  )
}

function Cell({
  label,
  value,
  tone = 'ink',
  className = '',
}: {
  label: string
  value: string
  tone?: 'ink' | 'income' | 'expense'
  className?: string
}) {
  const color = tone === 'income' ? 'text-income' : tone === 'expense' ? 'text-expense' : 'text-ink'

  return (
    <div className={`min-w-0 overflow-hidden px-3 py-3 ${className}`}>
      <p className="text-caption leading-none text-ink-muted">{label}</p>
      <p className={`tnum mt-1.5 whitespace-nowrap text-title leading-tight ${color}`}>
        <AnimatedAmount value={value}>{value}</AnimatedAmount>
      </p>
    </div>
  )
}
