/**
 * Позиция ленты истории.
 *
 * При открытии шита WebView иногда обнуляет прокрутку страницы (не через API —
 * просто сбрасывает scrollY). Поэтому позицию запоминаем в момент касания —
 * до любых действий — и возвращаем, когда шит закрывается.
 */

let remembered = 0
let tracking = false
/** Пока возвращаем прокрутку, не запоминаем новые значения */
let suppressUntil = 0

export function trackScrollForSheets(): void {
  if (tracking || typeof document === 'undefined') return
  tracking = true

  /*
   * Позицию фиксируем ТОЛЬКО в момент касания/клавиши.
   * Слушать scroll нельзя: WebView обнуляет прокрутку ещё до появления шита,
   * и обработчик успевает записать 0 вместо реальной позиции.
   */
  const remember = () => {
    if (performance.now() < suppressUntil) return
    if (document.querySelectorAll('[role="dialog"]').length > 0) return
    remembered = window.scrollY
  }

  document.addEventListener('pointerdown', remember, true)
  document.addEventListener('keydown', remember, true)
}

/** Вернуть ленту туда, где она была до открытия шита */
export function restoreScroll(): void {
  if (typeof window === 'undefined' || remembered <= 0) return
  const target = remembered
  // Не даём посторонним событиям прокрутки перезаписать сохранённое значение
  suppressUntil = performance.now() + 800
  requestAnimationFrame(() => {
    if (Math.abs(window.scrollY - target) > 1) window.scrollTo(0, target)
  })
}

export function currentScroll(): number {
  return remembered
}
