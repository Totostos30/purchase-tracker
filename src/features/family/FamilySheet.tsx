import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import type { FamilyMember } from '@/db/types'
import { deleteFamilyMember, renameFamilyMember, restoreFamilyMember } from '@/features/family/repo'
import { MAX_FAMILY_MEMBERS } from '@/features/family/split'
import { newId } from '@/lib/ids'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

interface FamilySheetProps {
  open: boolean
  onClose: () => void
}

/**
 * «Семья» в настройках: список людей, с которыми делим покупки.
 * Удалить можно только того, по кому ещё нет долей и долгов.
 */
export function FamilySheet({ open, onClose }: FamilySheetProps) {
  const members = useLiveQuery(
    () => db.familyMembers.orderBy('sort').toArray(),
    [],
    [] as FamilyMember[],
  )
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<FamilyMember | null>(null)
  const activeMembers = members.filter((member) => member.archived === 0)
  const archivedMembers = members.filter((member) => member.archived === 1)

  function resetForm() {
    setName('')
    setEditing(null)
  }

  async function save() {
    const trimmed = name.trim()
    if (!trimmed) return
    if (trimmed.length > 24) {
      toast.show('Имя — не длиннее 24 символов')
      return
    }

    const duplicate = members.some(
      (member) =>
        member.id !== editing?.id && member.name.toLowerCase() === trimmed.toLowerCase(),
    )
    if (duplicate) {
      toast.show('Такой человек уже есть')
      return
    }

    if (editing) {
      await renameFamilyMember(editing.id, trimmed)
      resetForm()
      toast.show('Имя обновлено')
      return
    }

    if (activeMembers.length >= MAX_FAMILY_MEMBERS) {
      toast.show(`Максимум ${MAX_FAMILY_MEMBERS} человек`)
      return
    }
    const now = Date.now()
    await db.familyMembers.add({
      id: newId(),
      name: trimmed,
      archived: 0,
      sort: now,
      createdAt: now,
      updatedAt: now,
    })
    resetForm()
  }

  async function remove(member: FamilyMember) {
    const result = await deleteFamilyMember(member.id)
    if (result === 'blocked') {
      toast.show('Есть открытый долг — сначала закройте его в «Долгах»')
      return
    }
    if (editing?.id === member.id) resetForm()
    toast.show(
      result === 'archived'
        ? 'Человек в архиве: история долгов сохранена'
        : 'Человек удалён из семьи',
    )
  }

  async function restore(member: FamilyMember) {
    await restoreFamilyMember(member.id)
    toast.show('Человек возвращён в семью')
  }

  function edit(member: FamilyMember) {
    setEditing(member)
    setName(member.name)
  }

  return (
    <Sheet open={open} onClose={onClose} title="Семья" size="full">
      <div className="pb-4">
        <p className="text-caption leading-[1.45] text-ink-muted">
          Люди, с которыми вы делите покупки. Долю выбираете отдельно у каждой позиции — при
          добавлении покупки или разборе чека. Долги появятся в «Деньгах → Долги» с пометкой
          «Семья».
        </p>

        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <input
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, 24))}
            placeholder={editing ? 'Новое имя' : 'Имя, например Аня'}
            aria-label={editing ? 'Новое имя члена семьи' : 'Имя нового члена семьи'}
            className="min-h-11 min-w-0 flex-1 rounded-sm border border-line-input bg-base px-3 text-small text-ink outline-none placeholder:text-ink-faint focus:border-accent"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="min-h-11 shrink-0 rounded-full bg-accent px-4 text-small font-medium text-accent-ink disabled:opacity-40"
          >
            {editing ? 'Сохранить' : 'Добавить'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-11 shrink-0 rounded-full px-3 text-small text-ink-muted"
            >
              Отмена
            </button>
          )}
        </form>

        <p className="mt-1 text-micro text-ink-faint">
          {activeMembers.length} из {MAX_FAMILY_MEMBERS} человек
        </p>

        {activeMembers.length === 0 ? (
          <p className="mt-4 rounded-md bg-surface-2 px-3.5 py-3 text-caption leading-[1.45] text-ink-muted">
            Пока никого нет. Добавьте тех, с кем делите продукты, готовку или общежитие.
          </p>
        ) : (
          <ul className="mt-4 overflow-hidden rounded-md bg-surface">
            {activeMembers.map((member, index) => (
              <li
                key={member.id}
                className={`flex items-center gap-3 px-3 py-2.5 ${
                  index < activeMembers.length - 1 ? 'border-b border-line/60' : ''
                }`}
              >
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-small font-medium text-accent"
                  aria-hidden
                >
                  {member.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate text-body text-ink">{member.name}</span>
                <button
                  type="button"
                  onClick={() => edit(member)}
                  aria-label={`Переименовать: ${member.name}`}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted active:bg-surface-2"
                >
                  <Icon name="pencil" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => void remove(member)}
                  aria-label={`Удалить: ${member.name}`}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted active:bg-surface-2"
                >
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {archivedMembers.length > 0 && (
          <div className="mt-5">
            <h3 className="pb-2 text-caption text-ink-muted">В архиве</h3>
            <ul className="overflow-hidden rounded-md bg-surface">
              {archivedMembers.map((member, index) => (
                <li
                  key={member.id}
                  className={`flex items-center gap-3 px-3 py-2.5 ${
                    index < archivedMembers.length - 1 ? 'border-b border-line/60' : ''
                  }`}
                >
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-small font-medium text-ink-faint"
                    aria-hidden
                  >
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-body text-ink-muted">
                    {member.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => void restore(member)}
                    className="min-h-11 shrink-0 rounded-full bg-surface-2 px-3 text-caption text-ink"
                  >
                    Вернуть
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Sheet>
  )
}
