import { flushSync } from 'react-dom'
import { useSyncExternalStore } from 'react'

/**
 * Крошечный hash-роутер.
 * Hash, а не History API — потому что в WebView/APK и при открытии
 * файла с диска пути с сервера не разрешаются, а hash работает всегда.
 *
 * Смена экрана обёрнута в View Transition: браузер снимает кадр «до», мы
 * синхронно применяем новый роут через flushSync, он снимает кадр «после»
 * и проигрывает переход на композиторе. rAF внутри колбэка не используем —
 * во время снятия кадров кадровый цикл может быть на паузе, и переход зависнет.
 */

type Listener = () => void
const listeners = new Set<Listener>()

type Starter = (callback: () => void) => { finished?: Promise<void> }

/** Последний разосланный роут: защита от повторной рассылки и лишних переходов */
let lastRoute: string | null = null
let transitionActive = false

function currentRoute(): string {
  if (typeof window === 'undefined') return '/'
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) return '/'
  return raw.startsWith('/') ? raw : `/${raw}`
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function notify(): void {
  lastRoute = currentRoute()
  listeners.forEach((listener) => listener())
}

/** Применить обновление внутри View Transition; второй переход не запускаем */
function withViewTransition(update: () => void): void {
  const start = (document as Document & { startViewTransition?: Starter }).startViewTransition

  if (typeof document === 'undefined' || !start || prefersReducedMotion() || transitionActive) {
    flushSync(update)
    return
  }

  transitionActive = true
  try {
    const handle = start.call(document, () => {
      // flushSync: DOM уже новый, когда браузер снимает кадр «после»
      flushSync(update)
    })
    const done = handle?.finished
    if (done && typeof done.finally === 'function') {
      void done.finally(() => {
        transitionActive = false
      })
    } else {
      transitionActive = false
    }
  } catch {
    transitionActive = false
    update()
  }
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener)

  const onChange = () => {
    if (currentRoute() === lastRoute) return
    withViewTransition(notify)
  }

  window.addEventListener('hashchange', onChange)
  // Кнопка «назад» в WebView иногда присылает только popstate
  window.addEventListener('popstate', onChange)

  return () => {
    listeners.delete(listener)
    window.removeEventListener('hashchange', onChange)
    window.removeEventListener('popstate', onChange)
  }
}

export function readRoute(): string {
  return currentRoute()
}

/** Путь без query: '/history' */
export function routePath(route: string): string {
  const i = route.indexOf('?')
  return i === -1 ? route : route.slice(0, i)
}

/** Параметры запроса роута: '/history?filter=food' → { filter: 'food' } */
export function routeParams(route: string): Record<string, string> {
  const i = route.indexOf('?')
  if (i === -1) return {}
  return Object.fromEntries(new URLSearchParams(route.slice(i + 1)))
}

export function navigate(to: string, opts?: { replace?: boolean }): void {
  const target = `#${to.startsWith('/') ? to : `/${to}`}`
  if (window.location.hash === target) return

  withViewTransition(() => {
    if (opts?.replace) {
      window.history.replaceState(null, '', target)
    } else {
      window.location.hash = target
    }
    // Сообщаем сразу, чтобы кадр «после» уже содержал новый экран.
    // Присваивание hash пришлёт hashchange — там роут сравним и не повторим.
    lastRoute = currentRoute()
    listeners.forEach((listener) => listener())
  })
}

export function useRoute(): string {
  return useSyncExternalStore(subscribe, currentRoute, () => '/')
}
