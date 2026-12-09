import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/app/App'
import { installDevHooks } from '@/app/devHooks'
import { initTheme } from '@/lib/theme'
import { isNativeApp } from '@/lib/platform'
import { applySystemInsets } from '@/lib/insets'
import '@/styles/global.css'

const BUILD_KEY = 'pt.build'
const BUILD_ID = `${__APP_VERSION__}|${__BUILD_COMMIT__}`

/**
 * В APK service worker не нужен: файлы уже лежат внутри приложения.
 * Но если он остался от прошлой установки (или WebView держит старые кэши),
 * после обновления приложение показывает старый интерфейс, а потом — пустой
 * экран при переходе на ленивый маршрут. Поэтому при смене сборки чистим
 * service worker и кэши и перезагружаемся ровно один раз.
 */
async function refreshNativeAssets(): Promise<boolean> {
  if (!isNativeApp()) return false

  let stored: string | null = null
  try {
    stored = localStorage.getItem(BUILD_KEY)
  } catch {
    return false
  }

  if (stored === BUILD_ID) return false

  try {
    localStorage.setItem(BUILD_KEY, BUILD_ID)
  } catch {
    /* приватный режим — не критично */
  }

  // Первый запуск после установки: чистить нечего
  if (!stored) return false

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((registration) => registration.unregister()))
    }
  } catch {
    /* нет доступа — пропускаем */
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    }
  } catch {
    /* нет доступа — пропускаем */
  }

  return true
}

/** Service worker только для веба: офлайн-PWA */
async function registerWebServiceWorker(): Promise<void> {
  if (isNativeApp()) return
  try {
    const { registerSW } = await import('virtual:pwa-register')
    registerSW({ immediate: true })
  } catch {
    /* без SW веб просто работает как обычный сайт */
  }
}

async function boot() {
  initTheme()
  installDevHooks()

  const needsReload = await refreshNativeAssets()
  if (needsReload) {
    // Один раз перезагружаемся уже с новыми файлами — дальше версия совпадёт
    window.location.reload()
    return
  }

  // Отступы системных панелей: без них липкие плашки уезжают под часы
  await applySystemInsets()

  void registerWebServiceWorker()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void boot()
