/**
 * Тема: 'system' | 'light' | 'dark'.
 * Результат пишется в <html data-theme="...">, CSS-переменные переключаются сами.
 */

export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'pt.theme'
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function getThemeMode(): ThemeMode {
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw === 'light' || raw === 'dark' ? raw : 'system'
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'system') return prefersDark ? 'dark' : 'light'
  return mode
}

function apply(resolved: ResolvedTheme): void {
  document.documentElement.dataset.theme = resolved
  const meta = document.querySelector('meta[name="theme-color"]:not([media])')
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#111712' : '#eff1e8')
}

export function setThemeMode(mode: ThemeMode): void {
  localStorage.setItem(STORAGE_KEY, mode)
  apply(resolveTheme(mode, media?.matches ?? false))
}

/** Вызывается один раз при старте: применяет сохранённую тему и следит за системной. */
export function initTheme(): void {
  apply(resolveTheme(getThemeMode(), media?.matches ?? false))
  media?.addEventListener('change', () => {
    if (getThemeMode() === 'system') apply(resolveTheme('system', media.matches))
  })
}
