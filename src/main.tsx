import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/app/App'
import { installDevHooks } from '@/app/devHooks'
import { initTheme } from '@/lib/theme'
import { isNativeApp } from '@/lib/platform'
import { applySystemInsets } from '@/lib/insets'
import { buildId, BUILD_KEY, planRefresh } from '@/lib/buildRefresh'
import { logError } from '@/lib/errorLog'
import { requestPersistentStorage } from '@/lib/storage'
import { startAutoBackupLoop } from '@/lib/autoBackup'
import { toast } from '@/ui/toastStore'
import '@/styles/global.css'

const BUILD_ID = buildId(__APP_VERSION__, __BUILD_COMMIT__)

/**
 * В APK service worker не нужен: файлы уже лежат внутри приложения.
 * Но если он остался от прошлой установки (или WebView держит старые кэши),
 * после обновления приложение показывает старый интерфейс, а потом — пустой
 * экран при переходе на ленивый маршрут. Поэтому при смене сборки чистим
 * service worker и кэши и перезагружаемся ровно один раз.
 */
async function refreshNativeAssets(): Promise<boolean> {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(BUILD_KEY)
  } catch {
    return false
  }

  const plan = planRefresh(stored, BUILD_ID, isNativeApp())
  if (!plan.remember && !plan.reload) return false

  try {
    localStorage.setItem(BUILD_KEY, BUILD_ID)
  } catch {
    /* приватный режим — не критично */
  }

  if (!plan.reload) return false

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

/**
 * Ошибки, которые не проходит через ErrorBoundary: упавший обработчик события,
 * отказ промиса. Пишем в тот же журнал, что и белый экран, — чтобы в настройках
 * было что показать, когда «просто ничего не произошло».
 */
function watchGlobalErrors(): void {
  window.addEventListener('error', (event) => {
    const error = event.error
    logError({
      where: 'window.error',
      message: error instanceof Error ? error.message : String(event.message || 'Ошибка скрипта'),
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    })
  })
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    logError({
      where: 'window.unhandledrejection',
      message: reason instanceof Error ? reason.message : String(reason ?? 'Отказ промиса'),
      ...(reason instanceof Error && reason.stack ? { stack: reason.stack } : {}),
    })
  })
}

async function boot() {
  initTheme()
  installDevHooks()
  watchGlobalErrors()

  // Постоянное хранилище: иначе система вправе вытеснить IndexedDB
  void requestPersistentStorage()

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

  // Автосохранение: раз в час проверяем, не пора ли сделать копию
  startAutoBackupLoop((entries) => {
    toast.show(`Автокопия сохранена: ${entries} записей`)
  })
}

void boot()
