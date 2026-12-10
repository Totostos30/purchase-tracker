import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { restoreScroll } from '@/lib/scrollMemory'

interface SheetProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  /** auto — по контенту, full — почти на весь экран */
  size?: 'auto' | 'full'
  /** Фиксированный низ шита: клавиатура, главная кнопка. Не скроллится. */
  footer?: ReactNode
  children: ReactNode
}

const SPRING = { type: 'spring', stiffness: 420, damping: 38, mass: 0.9 } as const

/**
 * Нижний шит (bottom sheet) — основной контейнер для форм на телефоне.
 * Закрывается: тапом по фону, свайвом вниз (110px или скорость), Esc.
 */
export function Sheet({ open, onClose, title, size = 'auto', footer, children }: SheetProps) {
  const reduced = useReducedMotion()
  const panelRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  /*
   * Закрывающийся шит ещё ~300 мс висит в DOM (анимация выхода) и иначе
   * перехватывает тапы по таббару: пользователь жмёт «вернуться к черновику»,
   * а попадает в уходящую подложку. Гасим pointer-events сразу при закрытии.
   */
  useEffect(() => {
    const node = overlayRef.current
    if (node) node.style.pointerEvents = open ? 'auto' : 'none'
  }, [open])

  // Фокус уходит в шит, Tab не выходит за его пределы, при закрытии — возвращается
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    panel?.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel) return
      const items = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (items.length === 0) return
      const first = items[0]!
      const last = items[items.length - 1]!
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.({ preventScroll: true })
    }
  }, [open])

  // Закрылись (или шит размонтирован) — возвращаем ленту на место:
  // WebView мог обнулить прокрутку страницы при открытии
  useEffect(() => {
    if (!open) return
    return () => {
      restoreScroll()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 700) onClose()
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <div ref={overlayRef} className="fixed inset-0" style={{ zIndex: 'var(--z-sheet)' }}>
          <motion.div
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            style={{ zIndex: 'var(--z-sheet-backdrop)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            className="absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-lg bg-surface text-ink shadow-[var(--shadow-sheet)]"
            style={{
              zIndex: 'var(--z-sheet)',
              maxHeight: size === 'full' ? '94dvh' : '88dvh',
              paddingBottom: footer ? 0 : 'calc(var(--safe-bottom) + 8px)',
            }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={reduced ? { duration: 0 } : SPRING}
            drag={reduced ? false : 'y'}
            dragDirectionLock
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={onDragEnd}
          >
            <div className="flex justify-center pt-2.5 pb-1" aria-hidden>
              <span className="h-1 w-9 rounded-full bg-line" />
            </div>

            {title !== undefined && (
              <header className="flex items-center justify-between gap-3 px-5 pt-1 pb-2">
                <h2 className="text-title font-semibold tracking-[-0.01em]">{title}</h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted active:bg-surface-2"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </header>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">{children}</div>

            {footer && (
              <div
                className="shrink-0 border-t border-line bg-surface px-4 pt-3"
                style={{ paddingBottom: 'calc(var(--safe-bottom) + 10px)' }}
              >
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
