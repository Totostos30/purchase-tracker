import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { unarchiveCategory } from '@/db/repo'
import type { Category, CategoryKind } from '@/db/types'
import { CategoryEditor } from '@/features/categories/CategoryEditor'
import { Icon, type IconName } from '@/ui/Icon'
import { toast } from '@/ui/toastStore'

export function CategoriesPage() {
  const reduced = useReducedMotion()
  const categoriesQuery = useLiveQuery(() => db.categories.toArray())
  const categories = categoriesQuery ?? []
  const counts = useLiveQuery(async () => {
    const entries = await db.entries.toArray()
    const map = new Map<string, number>()
    for (const e of entries) {
      if (!e.categoryId) continue
      map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + 1)
    }
    return map
  }, [], new Map<string, number>())

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [defaultKind, setDefaultKind] = useState<CategoryKind>('expense')
  const [showArchive, setShowArchive] = useState(false)

  const active = categories.filter((c) => c.archived === 0).sort((a, b) => a.sort - b.sort)
  const archived = categories.filter((c) => c.archived === 1).sort((a, b) => a.sort - b.sort)
  const loading = categoriesQuery === undefined

  function openNew(kind: CategoryKind) {
    setEditing(null)
    setDefaultKind(kind)
    setEditorOpen(true)
  }

  function openEdit(category: Category) {
    setEditing(category)
    setDefaultKind(category.kind)
    setEditorOpen(true)
  }

  const sections: { kind: CategoryKind; title: string }[] = [
    { kind: 'expense', title: 'Расходы' },
    { kind: 'income', title: 'Доходы' },
  ]

  if (loading) {
    return (
      <div className="space-y-2 px-4 pt-1" aria-hidden>
        {[28, 64, 64, 64, 64].map((h, i) => (
          <div key={i} className="animate-pulse rounded-[var(--r-sm)] bg-surface-2" style={{ height: h }} />
        ))}
      </div>
    )
  }

  return (
    <div className="px-4">
      {sections.map((section) => (
        <section key={section.kind} className="mt-2 first:mt-0">
          <header className="flex items-center justify-between px-1 pb-2">
            <h2 className="text-[13px] font-medium tracking-[0.02em] text-ink-muted">
              {section.title}
            </h2>
            <button
              type="button"
              onClick={() => openNew(section.kind)}
              className="flex min-h-11 items-center gap-1 rounded-full px-2 text-[13px] font-medium text-accent active:bg-surface-2"
            >
              <Icon name="plus" size={15} />
              Добавить
            </button>
          </header>

          <ul className="overflow-hidden rounded-[var(--r-md)] bg-surface">
            {active
              .filter((c) => c.kind === section.kind)
              .map((c, i, arr) => {
                const n = counts.get(c.id) ?? 0
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-surface-2 ${
                        i < arr.length - 1 ? 'border-b border-line/70' : ''
                      }`}
                    >
                      <span
                        className="grid size-9 shrink-0 place-items-center rounded-[10px] text-[17px]"
                        style={{ background: `color-mix(in oklab, ${c.color} 16%, transparent)` }}
                        aria-hidden
                      >
                        <Icon name={c.icon as IconName} size={20} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px]">{c.name}</span>
                        <span className="block text-[13px] text-ink-faint">
                          {n > 0 ? `${n} ${plural(n, 'запись', 'записи', 'записей')}` : 'пока пусто'}
                        </span>
                      </span>
                      <Icon name="chevron-right" size={16} className="shrink-0 text-ink-faint" />
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}

      {archived.length > 0 && (
        <section className="mt-5">
          <button
            type="button"
            onClick={() => setShowArchive((v) => !v)}
            className="flex w-full items-center justify-between px-1 pb-2 text-[13px] font-medium text-ink-faint"
            aria-expanded={showArchive}
          >
            <span>В архиве · {archived.length}</span>
            <motion.span animate={{ rotate: showArchive ? 90 : 0 }} transition={{ duration: 0.18 }}>
              <Icon name="chevron-right" size={14} />
            </motion.span>
          </button>

          <AnimatePresence initial={false}>
            {showArchive && (
              <motion.ul
                className="overflow-hidden rounded-[var(--r-md)] bg-surface"
                initial={reduced ? false : { height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={reduced ? undefined : { height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {archived.map((c) => (
                  <li key={c.id} className="border-b border-line/70 last:border-0">
                    <div className="flex items-center gap-3 px-3.5 py-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-surface-2 text-[16px] opacity-60" aria-hidden>
                        <Icon name={c.icon as IconName} size={20} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14px] text-ink-muted">{c.name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await unarchiveCategory(c.id)
                          toast.show(`«${c.name}» вернулась в список`)
                        }}
                        className="min-h-11 rounded-full px-2.5 text-[13px] font-medium text-accent active:bg-surface-2"
                      >
                        Вернуть
                      </button>
                    </div>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </section>
      )}

      <CategoryEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        category={editing}
        defaultKind={defaultKind}
        onSaved={(message) => toast.show(message)}
      />
    </div>
  )
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}
