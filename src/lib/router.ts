import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

/**
 * Крошечный hash-роутер.
 * Hash, а не History API — потому что в WebView/APK и при открытии
 * файла с диска пути с сервера не разрешаются, а hash работает всегда.
 */

type Listener = () => void
const listeners = new Set<Listener>()

function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  const onHashChange = () => listeners.forEach((listener) => listener())
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('popstate', onHashChange)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('hashchange', onHashChange)
    window.removeEventListener('popstate', onHashChange)
  }
}

export function readRoute(): string {
  if (typeof window === 'undefined') return '/'
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) return '/'
  return raw.startsWith('/') ? raw : `/${raw}`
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

  const notify = () => listeners.forEach((listener) => listener())
  const apply = (replace: boolean) => {
    window.history[replace ? 'replaceState' : 'pushState'](null, '', target)
    notify()
  }

  const documentWithTransitions = document as Document & {
    startViewTransition?: (callback: () => void | Promise<void>) => unknown
  }
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  if (!reducedMotion && typeof documentWithTransitions.startViewTransition === 'function') {
    try {
      documentWithTransitions.startViewTransition(() => {
        // DOM должен обновиться синхронно, иначе View Transitions снимет старый кадр
        flushSync(() => apply(Boolean(opts?.replace)))
      })
      return
    } catch {
      // нет поддержки/идёт другая трансформация — обычный переход
    }
  }

  if (opts?.replace) {
    apply(true)
  } else {
    window.location.hash = target
  }
}

export function useRoute(): string {
  return useSyncExternalStore(subscribe, readRoute, () => '/')
}
