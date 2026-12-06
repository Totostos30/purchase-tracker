/** Работаем ли внутри APK (Capacitor), а не в обычном браузере */
export function isNativeApp(): boolean {
  const capacitor = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; platform?: string }
  }).Capacitor
  if (!capacitor) return false
  if (typeof capacitor.isNativePlatform === 'function') return capacitor.isNativePlatform()
  return typeof capacitor.platform === 'string' && capacitor.platform !== 'web'
}
