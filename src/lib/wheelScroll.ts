/**
 * Горизонтальная прокрутка ряда плашек колесом мыши.
 *
 * На телефоне ряд листают пальцем, но на большом экране (и в десктопном браузере)
 * колесо по умолчанию крутит страницу вниз, и «лишние» плашки остаются невидимыми.
 * Здесь вертикальное колесо превращается в горизонтальный сдвиг — но только пока
 * ряд действительно прокручивается, иначе страница скроллится как обычно.
 */

/** Новое положение прокрутки: 0..max, без рывков на краях */
export function nextScrollLeft(current: number, delta: number, max: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(delta) || !Number.isFinite(max)) return 0
  if (max <= 0) return 0
  return Math.min(max, Math.max(0, current + delta))
}
