import { longDate, plural, type Stats } from '@/features/stats/aggregate'
import { money, quantity } from '@/features/stats/format'
import { Icon, type IconName } from '@/ui/Icon'

interface TopBlocksProps {
  stats: Stats
}

/**
 * Три смысловых блока после графиков: что беру чаще, куда уходит больше всего
 * и одна карточка про самые дорогие покупки. Списки — строками, без карточек.
 */
export function TopBlocks({ stats }: TopBlocksProps) {
  const byProducts = stats.topProducts !== null
  const frequency = stats.topProducts ?? stats.topPlaces
  const topSum = stats.slices[0]?.totalCents ?? 0

  return (
    <>
      <section className="mt-7" aria-labelledby="stats-frequent">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="stats-frequent" className="text-[13px] font-medium text-ink-muted">
            Чаще всего беру
          </h2>
          <p className="text-[13px] text-ink-muted">
            {byProducts ? 'по позициям чеков' : 'по местам покупок'}
          </p>
        </div>

        {frequency.length === 0 ? (
          <p className="mt-2 text-[14px] text-ink-muted">Покупок за период нет</p>
        ) : (
          <ol className="mt-1">
            {frequency.map((row, index) => (
              <li
                key={row.name}
                className="flex min-h-11 items-center gap-3 border-b border-line/60 py-2 last:border-0"
              >
                <span className="tnum w-4 shrink-0 text-[13px] text-ink-faint">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{row.name}</span>
                <span className="tnum shrink-0 whitespace-nowrap text-[13px] text-ink-muted">
                  {byProducts
                    ? quantity(row.count)
                    : `${row.count} ${plural(row.count, 'раз', 'раза', 'раз')}`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="mt-7" aria-labelledby="stats-top-categories">
        <h2 id="stats-top-categories" className="text-[13px] font-medium text-ink-muted">
          Больше всего трат
        </h2>

        {stats.slices.length === 0 ? (
          <p className="mt-2 text-[14px] text-ink-muted">Расходов за период нет</p>
        ) : (
          <ol className="mt-1">
            {stats.slices.slice(0, 5).map((slice, index) => (
              <li key={slice.categoryId} className="border-b border-line/60 py-2.5 last:border-0">
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                    <Icon name={slice.icon as IconName} size={14} className="mr-1 inline align-[-2px]" />
                    {slice.name}
                  </span>
                  <span className="tnum shrink-0 whitespace-nowrap text-[14px] text-ink">
                    {money(slice.totalCents)}
                  </span>
                  <span className="tnum w-9 shrink-0 text-right text-[13px] text-ink-muted">
                    {stats.slicePercents[index] ?? 0}%
                  </span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div
                    className="h-1 rounded-full bg-ink/45"
                    style={{
                      width: `${topSum > 0 ? Math.max(4, Math.min(100, (slice.totalCents / topSum) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="mt-7" aria-labelledby="stats-big">
        <h2 id="stats-big" className="text-[13px] font-medium text-ink-muted">
          Крупные траты
        </h2>

        <div className="mt-2 rounded-[var(--r-md)] bg-surface px-4 py-3.5">
          <h3 className="text-[13px] leading-none text-ink-muted">Самая дорогая покупка</h3>

          {stats.priciest ? (
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[16px] text-ink">
                  {stats.priciest.place || stats.priciest.note || 'Покупка'}
                </p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{longDate(stats.priciest.date)}</p>
              </div>
              <p className="tnum shrink-0 whitespace-nowrap text-[20px] leading-tight text-expense">
                −{money(stats.priciest.amountCents)}
              </p>
            </div>
          ) : (
            <p className="mt-2 text-[14px] text-ink-muted">Покупок за период нет</p>
          )}

          <div className="mt-3 border-t border-line/60 pt-3">
            <h3 className="text-[13px] leading-none text-ink-muted">Средний чек по месту</h3>

            {stats.avgPlaces.length === 0 ? (
              <p className="mt-2 text-[14px] text-ink-muted">Считать пока не из чего</p>
            ) : (
              <ul className="mt-1">
                {stats.avgPlaces.map((row) => (
                  <li key={row.place} className="flex items-baseline gap-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                      {row.place}
                    </span>
                    <span className="shrink-0 text-[13px] text-ink-muted">
                      {row.count} {plural(row.count, 'покупка', 'покупки', 'покупок')}
                    </span>
                    <span className="tnum shrink-0 whitespace-nowrap text-[14px] text-ink">
                      {money(row.avgCents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  )
}
