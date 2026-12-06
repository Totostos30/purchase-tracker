import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { addCategory, archiveCategory, updateCategory } from '@/db/repo'
import type { Category, CategoryKind } from '@/db/types'
import { CATEGORY_COLORS, CATEGORY_EMOJI } from '@/features/categories/palette'
import { Sheet } from '@/ui/Sheet'

interface CategoryEditorProps {
  open: boolean
  onClose: () => void
  /** null — создание новой */
  category: Category | null
  defaultKind: CategoryKind
  onSaved: (message: string) => void
}

const NAME_LIMIT = 24

export function CategoryEditor({ open, onClose, category, defaultKind, onSaved }: CategoryEditorProps) {
  const reduced = useReducedMotion()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState<string>(CATEGORY_EMOJI[0])
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0])
  const [kind, setKind] = useState<CategoryKind>(defaultKind)
  const [saving, setSaving] = useState(false)

  // Каждый раз при открытии шита — свежие значения
  useEffect(() => {
    if (!open) return
    setName(category?.name ?? '')
    setEmoji(category?.emoji ?? CATEGORY_EMOJI[0])
    setColor(category?.color ?? CATEGORY_COLORS[0])
    setKind(category?.kind ?? defaultKind)
    setSaving(false)
  }, [open, category, defaultKind])

  const isNew = category === null
  const valid = name.trim().length > 0

  async function save() {
    if (!valid || saving) return
    setSaving(true)
    try {
      if (isNew) {
        await addCategory({ name, emoji, color, kind })
        onSaved('Категория добавлена')
      } else {
        await updateCategory(category.id, { name: name.trim(), emoji, color })
        onSaved('Категория сохранена')
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  async function archive() {
    if (!category) return
    await archiveCategory(category.id)
    onSaved(`«${category.name}» в архиве`)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={isNew ? 'Новая категория' : 'Категория'}>
      <div className="pb-2">
        {/* Превью: как категория будет выглядеть в списке */}
        <div className="flex items-center gap-3 rounded-[var(--r-md)] bg-surface-2 px-4 py-3">
          <motion.span
            className="grid size-11 shrink-0 place-items-center rounded-[12px] text-[20px]"
            style={{ background: `color-mix(in oklab, ${color} 16%, transparent)` }}
            animate={reduced ? undefined : { scale: [1, 1.12, 1] }}
            transition={{ duration: 0.28 }}
            key={`${emoji}${color}`}
          >
            {emoji}
          </motion.span>
          <div className="min-w-0">
            <p className="truncate text-[16px] font-medium">{name.trim() || 'Без названия'}</p>
            <p className="text-[13px] text-ink-faint">
              {kind === 'expense' ? 'Расход' : 'Доход'}
              {!isNew && category.system ? ' · встроенная' : ''}
            </p>
          </div>
        </div>

        <label className="mt-4 block">
          <span className="text-[13px] font-medium text-ink-muted">Название</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, NAME_LIMIT))}
            maxLength={NAME_LIMIT}
            placeholder="Например, Продукты"
            enterKeyHint="done"
            className="mt-1.5 w-full rounded-[var(--r-sm)] border border-line bg-surface px-3.5 py-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
          />
        </label>

        {isNew && (
          <div className="mt-4">
            <span className="text-[13px] font-medium text-ink-muted">Тип</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-[var(--r-sm)] bg-surface-2 p-1">
              {(['expense', 'income'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className="relative rounded-[calc(var(--r-sm)-2px)] px-3 py-2 text-[14px]"
                >
                  {kind === k && (
                    <motion.span
                      layoutId="kind-pill"
                      className="absolute inset-0 rounded-[calc(var(--r-sm)-2px)] bg-surface"
                      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className={`relative ${kind === k ? 'font-medium text-ink' : 'text-ink-muted'}`}>
                    {k === 'expense' ? 'Расход' : 'Доход'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4">
          <span className="text-[13px] font-medium text-ink-muted">Эмодзи</span>
          <div className="mt-1.5 grid grid-cols-9 gap-1">
            {CATEGORY_EMOJI.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEmoji(e)}
                aria-label={`Эмодзи ${e}`}
                aria-pressed={emoji === e}
                className={`grid aspect-square place-items-center rounded-[10px] text-[19px] transition-colors ${
                  emoji === e ? 'bg-accent/15 ring-1 ring-accent' : 'bg-surface-2'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <span className="text-[13px] font-medium text-ink-muted">Цвет</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Цвет ${c}`}
                aria-pressed={color === c}
                className="grid size-9 place-items-center rounded-full"
                style={{ background: c }}
              >
                {color === c && (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={!valid || saving}
            className="flex-1 rounded-[var(--r-md)] bg-accent px-4 py-3.5 text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            {isNew ? 'Добавить' : 'Сохранить'}
          </button>
        </div>

        {!isNew && !category.system && (
          <button
            type="button"
            onClick={archive}
            className="mt-2 w-full rounded-[var(--r-md)] px-4 py-3 text-[14px] text-danger active:bg-surface-2"
          >
            Убрать в архив
          </button>
        )}
      </div>
    </Sheet>
  )
}
