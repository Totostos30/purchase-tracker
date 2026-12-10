import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { nextScrollLeft } from '@/lib/wheelScroll'

interface HScrollRowProps {
  children: ReactNode
  /** Дополнительные классы для самого прокручиваемого ряда */
  className?: string
  /** Инлайн-стили: отрицательные отступы под «жёлоб» экрана */
  style?: CSSProperties
  /** Подпись для скринридера: «Валюта», «Фильтр по категориям» */
  label?: string
  role?: string
}

/**
 * Один ряд плашек с горизонтальной прокруткой.
 *
 * Вертикальное колесо мыши/тачпада листает ряд вбок (см. lib/wheelScroll.ts),
 * палец листает как обычно. Полоса прокрутки скрыта — на телефоне она не нужна.
 */
export function HScrollRow({ children, className = '', style, label, role }: HScrollRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = rowRef.current
    if (!node) return

    const onWheel = (event: WheelEvent) => {
      // Ctrl+колесо — масштаб браузера, его не перехватываем
      if (event.ctrlKey || event.metaKey) return

      const max = node.scrollWidth - node.clientWidth
      if (max <= 1) return

      // Горизонтальный жест тачпада уже работает сам
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return

      const before = node.scrollLeft
      const after = nextScrollLeft(before, event.deltaY, max)
      if (after === before) return

      node.scrollLeft = after
      event.preventDefault()
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div
      ref={rowRef}
      className={`no-scrollbar overflow-x-auto overflow-y-hidden ${className}`}
      {...(role ? { role } : {})}
      {...(label ? { 'aria-label': label } : {})}
      style={{ scrollPaddingInline: 'var(--gutter)', ...style }}
    >
      {children}
    </div>
  )
}
