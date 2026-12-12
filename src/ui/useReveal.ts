import { useEffect, useRef } from 'react'

interface RevealOptions {
  /** Не дёргать страницу, если блок уже был на экране при первом рендере */
  skipInitial?: boolean
}

/**
 * Новый блок интерфейса сам ставится в центр экрана и мягко подсвечивается.
 *
 * `skipInitial` нужен для блоков, которые уже есть при открытии страницы:
 * настройки должны открываться сверху, а не прыгать к периоду автосохранения.
 * Для блоков, которые монтируются только в момент появления (пикер категорий),
 * передаём `skipInitial: false`.
 */
export function useReveal<T extends HTMLElement>(
  active = true,
  { skipInitial = true }: RevealOptions = {},
) {
  const ref = useRef<T>(null)
  const mounted = useRef(false)
  const wasActive = useRef(false)

  useEffect(() => {
    const previous = wasActive.current
    wasActive.current = active
    const initial = !mounted.current
    mounted.current = true

    if (!active) return
    // React StrictMode дважды запускает эффект на монтировании: не показываем
    // подсветку дважды и не сбрасываем «первый рендер». Для блоков,
    // смонтированных специально ради появления (skipInitial: false), второй
    // проход нужен: первый таймер уже снят cleanup-ом StrictMode.
    if (!initial && previous === active && skipInitial) return
    if (initial && skipInitial) return

    const element = ref.current
    if (!element) return

    let removeTimer = 0
    const scrollTimer = window.setTimeout(() => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      // Всегда в центр: даже если блок уже был виден, он должен стать главным
      element.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: reduced ? 'auto' : 'smooth',
      })
      element.classList.add('pt-reveal')
      removeTimer = window.setTimeout(() => element.classList.remove('pt-reveal'), 320)
    }, 70)

    return () => {
      window.clearTimeout(scrollTimer)
      window.clearTimeout(removeTimer)
      element.classList.remove('pt-reveal')
    }
  }, [active, skipInitial])

  return ref
}
