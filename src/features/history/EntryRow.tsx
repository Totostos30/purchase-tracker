import type { Category, Entry } from '@/db/types'
import { timeOf } from '@/lib/date'
import { formatAmount } from '@/lib/money'

interface EntryRowProps {
  entry: Entry
  category: Category | undefined
  onPress?: (entry: Entry) => void
}

/** Куда идут деньги для не-покупок: подпись и цвет */
function describeKind(entry: Entry): { label: string; className: string; sign: string } | null {
  switch (entry.kind) {
    case 'income':
      return { label: 'Доход', className: 'text-income', sign: '+' }
    case 'save_in':
      return { label: 'В копилку', className: 'text-savings', sign: '−' }
    case 'save_out':
      return { label: 'Из копилки', className: 'text-savings', sign: '+' }
    case 'loan_out':
      return { label: 'Дал в долг', className: 'text-debt', sign: '−' }
    case 'loan_out_back':
      return { label: 'Долг вернули', className: 'text-debt', sign: '+' }
    case 'loan_in':
      return { label: 'Взял в долг', className: 'text-debt', sign: '+' }
    case 'loan_in_repaid':
      return { label: 'Вернул долг', className: 'text-debt', sign: '−' }
    default:
      return null
  }
}

/**
 * Строка таблицы: время · что · сумма.
 * Покупки — обычным шрифтом, доходы и переводы — цветной подписью,
 * чтобы лента читалась как выписка, а не как набор карточек.
 */
export function EntryRow({ entry, category, onPress }: EntryRowProps) {
  const extra = describeKind(entry)
  const isExpense = entry.kind === 'expense'

  const title = entry.place ?? (isExpense ? 'Покупка' : (extra?.label ?? 'Запись'))
  const subtitleParts: string[] = []
  if (category && isExpense) subtitleParts.push(`${category.emoji} ${category.name}`)
  if (entry.note) subtitleParts.push(entry.note)
  const subtitle = subtitleParts.join(' · ')

  return (
    <li>
      <button
        type="button"
        onClick={() => onPress?.(entry)}
        className="grid w-full grid-cols-[48px_minmax(0,1fr)_auto] items-start gap-x-3 px-3.5 py-2.5 text-left active:bg-surface-2"
      >
      <span className="tnum pt-[3px] text-[13px] text-ink-faint">{timeOf(entry.createdAt)}</span>

      <span className="min-w-0">
        <span className="flex items-baseline gap-1.5">
          <span className="truncate text-[16px] leading-snug text-ink">{title}</span>
          {entry.groupId && (
            <span
              className="shrink-0 rounded-full bg-accent/12 px-2 py-[3px] text-[13px] font-medium text-accent"
              title="В группе покупок"
            >
              группа
            </span>
          )}
        </span>
        {subtitle && (
          <span className="mt-0.5 block truncate text-[13px] leading-snug text-ink-muted">
            {subtitle}
          </span>
        )}
      </span>

      <span className={`tnum whitespace-nowrap pt-[1px] text-[16px] ${extra?.className ?? 'text-ink'}`}>
        {extra?.sign ?? '−'}
        {formatAmount(entry.amountCents)}
        <span className="ml-0.5 text-[13px] text-ink-faint">₽</span>
      </span>
      </button>
    </li>
  )
}
