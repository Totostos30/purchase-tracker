import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from '@/lib/platform'

/** Высота системных панелей в CSS-пикселях (Android WebView) */
interface InsetsPlugin {
  get(): Promise<{ top: number; bottom: number }>
}

const Insets = registerPlugin<InsetsPlugin>('Insets')

/**
 * В WebView `env(safe-area-inset-top)` часто 0, поэтому плашка месяца уезжает
 * под часы и батарею. Спрашиваем отступы у нативного слоя и кладём их в те же
 * CSS-переменные, которыми пользуется вёрстка.
 */
export async function applySystemInsets(): Promise<void> {
  if (!isNativeApp() || typeof document === 'undefined') return

  try {
    const { top, bottom } = await Insets.get()
    const root = document.documentElement
    if (top > 0) root.style.setProperty('--safe-top', `${top}px`)
    if (bottom > 0) root.style.setProperty('--safe-bottom', `${bottom}px`)
  } catch {
    // плагина нет (веб) — остаются значения из env()
  }
}
