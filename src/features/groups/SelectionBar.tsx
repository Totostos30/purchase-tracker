import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { deleteEntries } from '@/db/repo'
import { useSelectionStore } from '@/features/groups/selectionStore'
import { GroupCreateSheet } from '@/features/groups/GroupCreateSheet'
import { formatMoney } from '@/lib/money'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

/**
 * Панель режима выбора: выезжает вместо таббара, показывает сколько выбрано
 * и на какую сумму, ведёт в создание группы. Пропадает, когда выбор пуст.
 */
export function SelectionBar() {
  const reduced = useReducedMotion()
  const active = useSelectionStore((s) => s.active)
  const items = useSelectionStore((s) => s.items)
  const clear = useSelectionStore((s) => s.clear)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const total = items.reduce((sum, e) => sum + e.amountCents, 0)

  async function removeSelected() {
    if (deleting) return
    setDeleting(true)
    try {
      const count = items.length
      await deleteEntries(items.map((entry) => entry.id))
      clear()
      setConfirmOpen(false)
      toast.show(`Удалено: ${count}`)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <AnimatePresence>
        {active && (
          <motion.div
            role="toolbar"
            aria-label="Действия с выбранными покупками"
            className="fixed inset-x-0 bottom-0 border-t border-line bg-surface"
            style={{
              zIndex: 'var(--z-actionbar)',
              paddingBottom: 'var(--safe-bottom)',
            }}
            initial={reduced ? { opacity: 0 } : { y: '110%' }}
            animate={reduced ? { opacity: 1 } : { y: 0 }}
            exit={reduced ? { opacity: 0 } : { y: '110%' }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 38 }}
          >
            <div className="flex h-[var(--tabbar-h)] items-center gap-2 px-4">
              <button
                type="button"
                onClick={clear}
                aria-label="Выйти из режима выбора"
                className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted active:bg-surface-2"
              >
                <Icon name="close" size={20} />
              </button>

              <p className="min-w-0 flex-1 text-caption leading-tight text-ink-muted">
                Выбрано {items.length}
                <span className="ml-1.5 tnum text-small text-ink">{formatMoney(total)}</span>
              </p>

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                aria-label="Удалить выбранное"
                className="grid size-11 shrink-0 place-items-center rounded-full text-danger active:bg-danger/10"
              >
                <Icon name="trash" size={18} />
              </button>

              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-small font-medium text-accent-ink active:opacity-85"
              >
                В группу
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <GroupCreateSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        entries={items}
      />

      <Sheet open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Удалить выбранное?">
        <div className="pb-4">
          <p className="text-body text-ink">
            {items.length} {items.length === 1 ? 'запись' : 'записей'} на{' '}
            <span className="tnum">{formatMoney(total)}</span>
          </p>
          <p className="mt-1 text-caption leading-[1.45] text-ink-muted">
            Удалятся и связанные долги: если по ним уже возвращали деньги, возврат отменится и долг
            снова станет открытым. Сами операции возврата и займы тоже исчезнут, если удаляете их.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => void removeSelected()}
              className="min-h-[52px] flex-1 rounded-md bg-danger px-4 text-body font-medium text-ink-inverse disabled:opacity-40"
            >
              {deleting ? 'Удаляем…' : 'Удалить'}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmOpen(false)}
              className="min-h-[52px] rounded-md px-4 text-body text-ink-muted disabled:opacity-40"
            >
              Отмена
            </button>
          </div>
        </div>
      </Sheet>
    </>
  )
}
