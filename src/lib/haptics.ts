import { isNativeApp } from '@/lib/platform'

/**
 * Тактильная отдача на ключевых действиях. Нужна только в APK: в браузере
 * Haptics нет, а тащить плагин в основной бандл незачем — грузим по требованию.
 */
export function tapHaptic(style: 'light' | 'medium' = 'light'): void {
  if (!isNativeApp()) return
  void (async () => {
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
      await Haptics.impact({
        style: style === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
      })
    } catch {
      /* плагин недоступен — жест остаётся без вибрации */
    }
  })()
}
