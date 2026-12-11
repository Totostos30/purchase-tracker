import { useEffect, useRef } from 'react'

/**
 * Новый блок интерфейса сам подкручивается в зону видимости и мягко
 * подсвечивается. Нужен для подтверждений и раскрывающихся списков, которые
 * появляются ниже экрана: иначе пользователь нажимает кнопку и не видит ответа.
 */
export function useReveal<T extends HTMLElement>(active = true) {
  const ref = useRef<T>(null)

  useEffect(() => {
    if (!active) return
    const element = ref.current
    if (!element) return

    let removeTimer = 0
    const scrollTimer = window.setTimeout(() => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      element.scrollIntoView({
        block: 'nearest',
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
  }, [active])

  return ref
}
