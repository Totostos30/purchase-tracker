import type { FamilyMember } from '@/db/types'

interface MemberChipsProps {
  members: readonly FamilyMember[]
  selected: readonly string[]
  onToggle: (memberId: string) => void
  /** компактные чипы для позиций чека */
  compact?: boolean
  label?: string
}

/**
 * Чипы «с кем делим»: нажатие включает/выключает человека.
 * «Я» не показываем — плательщик и так понятен, моя доля считается сама.
 */
export function MemberChips({ members, selected, onToggle, compact, label }: MemberChipsProps) {
  if (members.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label ?? 'С кем делим'}>
      {members.map((member) => {
        const active = selected.includes(member.id)
        return (
          <button
            key={member.id}
            type="button"
            aria-pressed={active}
            onClick={() => onToggle(member.id)}
            className={`shrink-0 rounded-full font-medium transition-colors ${
              compact ? 'min-h-8 px-2.5 text-caption' : 'min-h-11 px-3.5 text-small'
            } ${active ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink-muted'}`}
          >
            {member.name}
          </button>
        )
      })}
    </div>
  )
}
