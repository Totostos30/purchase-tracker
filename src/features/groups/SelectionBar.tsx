import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useSelectionStore } from '@/features/groups/selectionStore'
import { GroupCreateSheet } from '@/features/groups/GroupCreateSheet'
import { formatMoney } from '@/lib/money'
import { Icon } from '@/ui/Icon'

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

  const total = items.reduce((sum, e) => sum + e.amountCents, 0)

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
                <Icon name="close" size={18} />
              </button>

              <p className="min-w-0 flex-1 text-[13px] leading-tight text-ink-muted">
                Выбрано {items.length}
                <span className="ml-1.5 tnum text-[14px] text-ink">{formatMoney(total)}</span>
              </p>

              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink active:opacity-85 transition-transform duration-100 active:scale-[.97]"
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
    </>
  )
}
