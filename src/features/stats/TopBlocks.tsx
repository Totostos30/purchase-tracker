import { type Stats } from '@/features/stats/aggregate'
import { money } from '@/features/stats/format'
import { Icon, type IconName } from '@/ui/Icon'

interface TopBlocksProps {
  stats: Stats
}

/** Блок «Больше всего трат»: категории и их доли. Списки — строками, без карточек. */
export function TopBlocks({ stats }: TopBlocksProps) {
  const topSum = stats.slices[0]?.totalCents ?? 0

  return (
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
  )
}
