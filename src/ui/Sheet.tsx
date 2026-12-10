import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useReducedMotion } from 'motion/react'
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

/** Длительность выезда: только transform, поэтому это композиторный слой */
const SLIDE_MS = 300
const FADE_MS = 200
const DRAG_CLOSE_PX = 110
const DRAG_CLOSE_VELOCITY = 0.7

/**
 * Нижний шит (bottom sheet) — основной контейнер для форм на телефоне.
 *
 * Анимация открытия/закрытия — чистый CSS `transform` (композитор, без расчёта
 * пружины в JS на каждом кадре) с задержкой на кадр, чтобы контент успел
 * отрисоваться за пределами экрана. Закрывается: тапом по фону, свайвом вниз
 * за шапку, Esc.
 */
export function Sheet({ open, onClose, title, size = 'auto', footer, children }: SheetProps) {
  const reduced = useReducedMotion()
  const panelRef = useRef<HTMLDivElement>(null)
  /** Оставляем шит в DOM, пока идёт анимация закрытия */
  const [alive, setAlive] = useState(open)
  const [visible, setVisible] = useState(false)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ startY: number; startX: number; dy: number; startedAt: number; pointerId: number } | null>(null)

  // Открытие: сначала монтируем контент, затем (через кадр) выезжаем
  useEffect(() => {
    if (!open) return
    setAlive(true)
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setVisible(true))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [open])

  // Закрытие: сдвигаем вниз, DOM убираем после анимации
  useEffect(() => {
    if (open) return
    // Снимаем фокус с полей сразу: иначе клавиатура остаётся открытой и
    // первый тап по таббару уходит на её закрытие (кнопка «не нажимается»)
    const active = document.activeElement
    if (active instanceof HTMLElement && panelRef.current?.contains(active)) active.blur()
    setVisible(false)
    if (!alive) return
    const timer = setTimeout(() => setAlive(false), reduced ? 0 : SLIDE_MS + 60)
    return () => clearTimeout(timer)
  }, [open, alive, reduced])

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
      // Возвращаем фокус только если элемент ещё в документе: триггер
      // (например, «плюс») мог быть заменён на «вернуть черновик»
      if (previous?.isConnected) previous.focus({ preventScroll: true })
      else {
        const active = document.activeElement
        if (active instanceof HTMLElement && panelRef.current?.contains(active)) active.blur()
      }
    }
  }, [open])

  // Закрылись (или шит размонтирован) — возвращаем ленту на место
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

  /* --------------------------- свайп за шапку --------------------------- */

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (reduced || event.button !== 0) return
    // Кнопки в шапке (закрыть) не превращаем в перетаскивание
    if (event.target instanceof Element && event.target.closest('button')) return
    drag.current = {
      startY: event.clientY,
      startX: event.clientX,
      dy: 0,
      startedAt: performance.now(),
      pointerId: event.pointerId,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const dy = event.clientY - current.startY
    const dx = event.clientX - current.startX
    if (dy <= 0) {
      current.dy = 0
      if (panelRef.current) panelRef.current.style.transform = ''
      return
    }
    // Горизонтальный жест сильнее — это не закрытие, отпускаем
    if (Math.abs(dx) > dy * 1.5) {
      current.dy = 0
      if (panelRef.current) panelRef.current.style.transform = ''
      return
    }
    current.dy = dy
    if (panelRef.current) panelRef.current.style.transform = `translateY(${Math.round(dy)}px)`
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    setDragging(false)
    if (panelRef.current) panelRef.current.style.transform = ''
    const elapsed = Math.max(1, performance.now() - current.startedAt)
    const velocity = current.dy / elapsed
    if (current.dy > DRAG_CLOSE_PX || velocity > DRAG_CLOSE_VELOCITY) onClose()
  }

  if (!open && !alive) return null

  return createPortal(
    <div
      className={`fixed inset-0 ${visible ? '' : 'pointer-events-none'}`}
      style={{ zIndex: 'var(--z-sheet)' }}
    >
      <div
        className={`absolute inset-0 bg-black/50 transition-opacity ${visible ? 'opacity-100' : 'opacity-0'}`}
        style={{ zIndex: 'var(--z-sheet-backdrop)', transitionDuration: reduced ? '0ms' : `${FADE_MS}ms` }}
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-lg bg-surface text-ink shadow-[var(--shadow-sheet)] will-change-transform ${
          dragging ? 'transition-none' : 'transition-transform'
        } ${visible ? 'translate-y-0' : 'translate-y-full'}`}
        style={{
          zIndex: 'var(--z-sheet)',
          maxHeight: size === 'full' ? '94dvh' : '88dvh',
          paddingBottom: footer ? 0 : 'calc(var(--safe-bottom) + 8px)',
          transitionDuration: reduced ? '0ms' : dragging ? '0ms' : `${SLIDE_MS}ms`,
          transitionTimingFunction: 'var(--ease-spring)',
        }}
      >
        {/* Зона свайпа: ручка и шапка. Контент скроллится независимо */}
        <div
          className="shrink-0 touch-none"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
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
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">{children}</div>

        {footer && (
          <div
            className="shrink-0 border-t border-line bg-surface px-4 pt-3"
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 10px)' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
