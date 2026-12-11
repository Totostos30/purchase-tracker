import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import type { Category, Entry, Group } from '@/db/types'
import { editor } from '@/features/entries/editorStore'
import { takeSaved } from '@/features/entries/recentSave'
import { EntryRow } from '@/features/history/EntryRow'
import { useHistoryData } from '@/features/history/useHistoryData'
import { dayHeading, dayMonth } from '@/lib/date'
import { formatAmount } from '@/lib/money'
import { AnimatedAmount } from '@/ui/AnimatedAmount'
import { navigate } from '@/lib/router'
import { Icon, type IconName } from '@/ui/Icon'
import { currencySymbol } from '@/lib/currency'

/** Высота липкой плашки месяца — на неё опирается липкий заголовок дня */
const MONTH_BAR = 34

export function HistoryPage() {
  const [groupFilter, setGroupFilter] = useState<string | null>(null)
  const { months, categories, loading, canLoadMore, loadMore } = useHistoryData({ groupId: groupFilter })
  const [filter, setFilter] = useState<string | null>(null)
  const [flashId, setFlashId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [empty, setEmpty] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [showTop, setShowTop] = useState(false)

  const hasAny = useLiveQuery(() => db.entries.count().then((n) => n > 0), [], null)
  useEffect(() => {
    if (hasAny === false) setEmpty(true)
    else setEmpty(false)
  }, [hasAny])

  // Только что сохранённая запись: подсвечиваем её один раз
  useEffect(() => {
    const saved = takeSaved()
    if (!saved) return
    setFlashId(saved)
    const timer = setTimeout(() => setFlashId(null), 500)
    return () => clearTimeout(timer)
  }, [months])

  // Поиск с задержкой: не дёргаем базу на каждую букву
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchQuery.trim().toLowerCase()), 200)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const searchResults = useLiveQuery(
    async () => {
      if (!searchTerm) return [] as Entry[]
      const [entries, groups] = await Promise.all([db.entries.toArray(), db.groups.toArray()])
      // Поиск по группе: слова из названия группы тоже находят её покупки
      const matchedGroups = new Set(
        groups
          .filter((group) => group.title.toLowerCase().includes(searchTerm))
          .map((group) => group.id),
      )
      return entries
        .filter((entry) => {
          const title = (entry.title ?? '').toLowerCase()
          // Заметка видна в строке — значит, должна и находиться поиском
          const note = (entry.note ?? '').toLowerCase()
          const amount = (entry.amountCents / 100).toFixed(2)
          const inGroup = entry.groupId ? matchedGroups.has(entry.groupId) : false
          return title.includes(searchTerm) || note.includes(searchTerm) || amount.includes(searchTerm) || inGroup
        })
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .slice(0, 60)
    },
    [searchTerm],
    [] as Entry[],
  )

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const groups = useLiveQuery(() => db.groups.toArray(), [], [] as Group[])
  const groupsById = useMemo(() => new Map(groups.map((group) => [group.id, group])), [groups])

  /**
   * Покупки одной группы, разложенные по дням.
   * В каждом дне группа рисуется отдельным блоком (со своей шапкой и суммой дня),
   * а в статистике вся группа по-прежнему считается одной тратой.
   */
  const groupEntriesByDay = useMemo(() => {
    const map = new Map<string, Entry[]>()
    for (const month of months) {
      for (const day of month.days) {
        for (const entry of day.entries) {
          if (!entry.groupId) continue
          const key = `${day.date}|${entry.groupId}`
          const list = map.get(key) ?? []
          list.push(entry)
          map.set(key, list)
        }
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.createdAt - a.createdAt)
    }
    return map
  }, [months])

  /**
   * Чипы фильтра: ВСЕ категории, которые встречаются в загруженном окне истории.
   * Раньше показывали только шесть самых частых — из-за этого часть категорий
   * нельзя было выбрать. Порядок: частые сверху, при равенстве — по sort.
   */
  const topCategories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of months) {
      for (const d of m.days) {
        for (const e of d.entries) {
          if (e.kind !== 'expense' || !e.categoryId) continue
          counts.set(e.categoryId, (counts.get(e.categoryId) ?? 0) + 1)
        }
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ category: byId.get(id), count }))
      .filter((row): row is { category: Category; count: number } => Boolean(row.category))
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.category.sort - b.category.sort ||
          a.category.name.localeCompare(b.category.name, 'ru'),
      )
      .map((row) => row.category)
  }, [months, byId])

  /** Применяем фильтр к дням и пересчитываем суммы дня и месяца */
  const view = useMemo(() => {
    return months.map((month) => {
      if (!filter) return month
      const days = month.days
        .map((day) => {
          const entries = day.entries.filter((e) => e.categoryId === filter)
          let spent = 0
          let income = 0
          for (const e of entries) {
            if (e.kind === 'expense') spent += e.amountCents
            else if (e.kind === 'income') income += e.amountCents
          }
          return { ...day, entries, spentCents: spent, incomeCents: income }
        })
        .filter((day) => day.entries.length > 0)
      let spent = 0
      let income = 0
      for (const day of days) {
        spent += day.spentCents
        income += day.incomeCents
      }
      return { ...month, days, spentCents: spent, incomeCents: income }
    })
  }, [months, filter])

  const nothingFound = !loading && view.every((m) => m.days.length === 0)

  // Кнопка «наверх» появляется, когда лента прокручена
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 480)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // «Показать раньше» — бесконечная подгрузка предыдущего месяца
  useEffect(() => {
    const node = sentinel.current
    if (!node || !canLoadMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore()
      },
      { rootMargin: '400px 0px' },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [canLoadMore, loadMore])

  if (empty) return <EmptyHistory />

  return (
    <div className="pb-2">
      {/* Системная строка: когда лента уезжает наверх, её перекрывает эта полоса.
          В обычном положении она прозрачна для глаза — фон тот же, что у страницы. */}
      <div
        aria-hidden
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 'var(--safe-top)',
          background: 'var(--c-base)',
          zIndex: 'var(--z-tabbar)',
        }}
      />
      {/* Поиск */}
      <div className="px-4 pb-2">
        <div className="relative">
          <input
            ref={searchRef}
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Поиск: название, заметка или сумма"
            aria-label="Поиск по истории"
            className="min-h-11 w-full rounded-full border border-line-input bg-surface pl-3.5 pr-12 text-small outline-none placeholder:text-ink-faint focus:border-accent"
          />
          {searchQuery !== '' && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('')
                searchRef.current?.focus({ preventScroll: true })
              }}
              aria-label="Очистить поиск"
              className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-muted active:bg-surface-2"
            >
              <Icon name="close" size={16} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {/* Фильтры. Это переключатели-кнопки (aria-pressed), а не вкладки:
          вкладки требуют стрелок и связанных панелей, а здесь просто фильтр списка. */}
      <div className="no-scrollbar -mx-0 flex gap-2 overflow-x-auto px-4 pb-3" role="group" aria-label="Фильтр по категориям">
        <Chip active={filter === null} onClick={() => setFilter(null)}>
          Все
        </Chip>
        {topCategories.map((c) => (
          <Chip
            key={c.id}
            active={filter === c.id}
            onClick={() => setFilter((prev) => (prev === c.id ? null : c.id))}
          >
            <Icon name={c.icon as IconName} size={14} />
            <span>{c.name}</span>
          </Chip>
        ))}
        </div>

      {groups.length > 0 && (
        <div
          className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-3"
          role="group"
          aria-label="Фильтр по группам"
        >
          <Chip active={groupFilter === null} onClick={() => setGroupFilter(null)}>
            Все группы
          </Chip>
          {groups.map((group) => (
            <Chip
              key={group.id}
              active={groupFilter === group.id}
              onClick={() => setGroupFilter((prev) => (prev === group.id ? null : group.id))}
            >
              <Icon name={(group.icon ?? 'receipt') as IconName} size={14} />
              <span className="max-w-[140px] truncate">{group.title}</span>
            </Chip>
          ))}
        </div>
      )}

      {loading && <Skeleton />}

      {nothingFound && (
        <p className="px-5 py-16 text-center text-small text-ink-muted">
          За это время по фильтру ничего нет.
        </p>
      )}

      {searchTerm !== '' ? (
        <div className="px-4 pb-4">
          <p className="pb-2 text-caption text-ink-muted">
            {searchResults.length === 0
              ? `По запросу «${searchTerm}» ничего не найдено`
              : `Найдено: ${searchResults.length}`}
          </p>
          <ul className="overflow-hidden rounded-md bg-surface">
            {searchResults.map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                category={byId.get(entry.categoryId ?? '')}
                onPress={(item) => editor.openEdit(item)}
                flash={flashId === entry.id}
              />
            ))}
          </ul>
          {/* Результаты поиска подставляются вместо ленты */}
        </div>
      ) : (
      <div key={filter ?? 'all'} className="pt-fade-in">
      {view
        .filter((month) => month.days.length > 0)
        .map((month) => (
        <section key={month.key} aria-label={month.label}>
          {/* Липкая плашка месяца */}
          <div
            data-month-bar
            className="sticky z-20 flex items-baseline justify-between border-b border-line bg-base/92 px-4 pt-2 pb-1.5 backdrop-blur-md"
            style={{
              // липнет под системной строкой; отступ сверху появляется только в липком состоянии
              top: 'var(--safe-top)',
              height: MONTH_BAR,
            }}
          >
            <h2 className="text-caption font-semibold capitalize tracking-[0.01em] text-ink">
              {month.label}
            </h2>
            <p className="tnum text-caption text-ink-muted">
              {month.incomeCents > 0 && (
                <span className="mr-2 text-income">+{formatAmount(month.incomeCents)}</span>
              )}
              <span>−{formatAmount(month.spentCents)} {currencySymbol()}</span>
            </p>
          </div>

          {month.days.map((day) => (
            <div key={day.date} className="relative">
              {/* Заголовок дня: слабый тинт, чтобы дата читалась как разделитель таблицы */}
              <div
                data-day-header
                className="sticky z-10 flex items-baseline justify-between px-4 py-1.5"
                style={{
                  // под плашкой месяца с учётом системного отступа
                  top: `calc(var(--safe-top) + ${MONTH_BAR}px)`,
                  background: 'var(--c-day-tint)',
                  boxShadow: 'inset 0 -1px 0 var(--c-line)',
                }}
              >
                <h3 className="text-caption font-medium text-ink-muted">{dayHeading(day.date)}</h3>
                <p className="tnum text-caption text-ink-faint">
                  {day.incomeCents > 0 && (
                    <span className="mr-2 text-income">
                      <AnimatedAmount value={day.incomeCents}>
                        +{formatAmount(day.incomeCents)}
                      </AnimatedAmount>
                    </span>
                  )}
                  {day.spentCents > 0 && (
                    <span>
                      <AnimatedAmount value={day.spentCents}>
                        −{formatAmount(day.spentCents)} {currencySymbol()}
                      </AnimatedAmount>
                    </span>
                  )}
                </p>
              </div>

              <ul className="divide-y divide-line/50">
                {day.entries.map((entry: Entry) => {
                  if (!entry.groupId) {
                    return (
                      <EntryRow
                        key={entry.id}
                        entry={entry}
                        category={byId.get(entry.categoryId ?? '')}
                        onPress={(e) => editor.openEdit(e)}
                        flash={flashId === entry.id}
                      />
                    )
                  }
                  // группу показываем один раз в этом дне — у её самой свежей записи
                  const groupItems = groupEntriesByDay.get(`${entry.date}|${entry.groupId}`)
                  if (!groupItems || groupItems[0]?.id !== entry.id) return null
                  return (
                    <GroupBlock
                      key={`group-${entry.date}-${entry.groupId}`}
                      group={groupsById.get(entry.groupId)}
                      entries={groupItems}
                      categories={byId}
                    />
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
      </div>
      )}

      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Наверх"
        className={`fixed right-4 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-[var(--shadow-fab)] transition-opacity duration-150 ${
          showTop ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        style={{ bottom: 'calc(var(--tabbar-h) + var(--safe-bottom) + 16px)', zIndex: 'var(--z-fab)' }}
      >
        <Icon name="chevron-up" size={20} />
      </button>

      <div ref={sentinel} className="h-10" aria-hidden />
      {!canLoadMore && !loading && (
        <p className="py-6 text-center text-caption text-ink-faint">Это всё, что есть за 24 месяца</p>
      )}
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  // Без общего layoutId: переезд плашки между рядами фильтров выглядел как
  // «клон», который летит и прячется за соседнюю плитку. Просто цвет.
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3.5 text-caption transition-colors duration-150 ${
        active ? 'bg-accent text-accent-ink' : 'bg-surface text-ink-muted'
      }`}
    >
      <span className="relative flex items-center gap-1.5">{children}</span>
    </button>
  )
}

function Skeleton() {
  const heights = [76, 76, 118, 76]
  return (
    <div className="px-4" aria-hidden>
      {heights.map((h, i) => (
        <div
          key={i}
          className="mb-2 animate-pulse rounded-sm bg-surface-2"
          style={{ height: h, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  )
}

function EmptyHistory() {
  const reduced = useReducedMotion()
  return (
    <motion.div
      className="px-5 pt-10"
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="rounded-lg bg-surface px-5 py-7 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-surface-2 text-title-xl" aria-hidden>
          <Icon name="receipt" size={24} />
        </span>
        <h2 className="mt-4 text-title font-semibold">Пока пусто</h2>
        <p className="mx-auto mt-1.5 max-w-[30ch] text-small leading-[1.5] text-ink-muted">
          Добавьте первую покупку кнопкой «плюс» внизу или загрузите демо-данные в настройках.
        </p>
        <button
          type="button"
          onClick={() => (window.location.hash = '/settings')}
          className="mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-small font-medium text-ink"
        >
          Перейти в настройки
          <Icon name="chevron-right" size={16} />
        </button>
      </div>
    </motion.div>
  )
}

/**
 * Группа покупок в ленте: общий прямоугольник, сверху — название группы и итог.
 * Внутри — сами покупки, чтобы было видно, из чего группа собрана.
 */
function GroupBlock({
  group,
  entries,
  categories,
}: {
  group: Group | undefined
  entries: Entry[]
  categories: Map<string, Category>
}) {
  const total = entries.reduce((sum, entry) => sum + entry.amountCents, 0)
  const oldest = entries[entries.length - 1]
  const title = group?.title ?? 'Группа покупок'

  return (
    <li className="px-3 py-2">
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        <button
          type="button"
          onClick={() => group && navigate(`/group?id=${group.id}`)}
          className="flex w-full items-center gap-2 bg-surface-2 px-3 py-2 text-left active:opacity-80"
        >
          <Icon name={(group?.icon ?? 'receipt') as IconName} size={16} className="shrink-0 text-ink-muted" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-small font-medium">{title}</span>
            <span className="block text-caption text-ink-muted">
              {entries.length} поз.{oldest ? ` · ${dayMonth(oldest.date)}` : ''}
            </span>
          </span>
          <span className="tnum shrink-0 text-small text-ink">−{formatAmount(total)} {currencySymbol()}</span>
          <Icon name="chevron-right" size={16} className="shrink-0 text-ink-faint" />
        </button>
        <ul className="divide-y divide-line/50">
          {entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              category={categories.get(entry.categoryId ?? '')}
              onPress={(e) => editor.openEdit(e)}
            />
          ))}
        </ul>
      </div>
    </li>
  )
}