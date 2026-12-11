/**
 * Тема: 'system' | 'light' | 'dark' + палитра.
 * Результат пишется в <html data-theme="..." data-palette="...">,
 * CSS-переменные переключаются сами.
 */

export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'
export type ThemePaletteId = 'paper' | 'mint' | 'sand' | 'sky' | 'plum'

export interface ThemePaletteInfo {
  id: ThemePaletteId
  name: string
  /** цвета для кружка: фон и акцент светлой темы */
  light: [string, string, string]
  /** то же для тёмной */
  dark: [string, string, string]
}

export const THEME_PALETTES: ThemePaletteInfo[] = [
  { id: 'paper', name: 'Бумага', light: ['#eff1e8', '#f8f9f3', '#0d5f5c'], dark: ['#111712', '#171f19', '#63d6cb'] },
  { id: 'mint', name: 'Мята', light: ['#eef4ef', '#f8fbf8', '#0e6751'], dark: ['#0e1712', '#151f18', '#63d8ad'] },
  { id: 'sand', name: 'Песок', light: ['#f3eee5', '#fbf7f1', '#944a2b'], dark: ['#1a1410', '#221a14', '#e8a67c'] },
  { id: 'sky', name: 'Небо', light: ['#eef2f8', '#f8fafd', '#2b5e9c'], dark: ['#0f161f', '#151e29', '#82b7ee'] },
  { id: 'plum', name: 'Слива', light: ['#f3edf3', '#fbf7fa', '#7b3e67'], dark: ['#171017', '#1f161f', '#e29ac8'] },
]

const STORAGE_KEY = 'pt.theme'
const PALETTE_KEY = 'pt.palette'
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

const PALETTE_IDS = new Set<ThemePaletteId>(THEME_PALETTES.map((palette) => palette.id))

/** Цвет системной панели: у каждой палитры свой фон */
const THEME_COLORS: Record<ThemePaletteId, Record<ResolvedTheme, string>> = {
  paper: { light: '#eff1e8', dark: '#111712' },
  mint: { light: '#eef4ef', dark: '#0e1712' },
  sand: { light: '#f3eee5', dark: '#1a1410' },
  sky: { light: '#eef2f8', dark: '#0f161f' },
  plum: { light: '#f3edf3', dark: '#171017' },
}

export function getThemeMode(): ThemeMode {
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw === 'light' || raw === 'dark' ? raw : 'system'
}

export function getThemePalette(): ThemePaletteId {
  const raw = localStorage.getItem(PALETTE_KEY)
  return raw && PALETTE_IDS.has(raw as ThemePaletteId) ? (raw as ThemePaletteId) : 'paper'
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'system') return prefersDark ? 'dark' : 'light'
  return mode
}

function apply(resolved: ResolvedTheme): void {
  const palette = getThemePalette()
  document.documentElement.dataset.theme = resolved
  document.documentElement.dataset.palette = palette
  const meta = document.querySelector('meta[name="theme-color"]:not([media])')
  if (meta) meta.setAttribute('content', THEME_COLORS[palette][resolved])
}

export function setThemeMode(mode: ThemeMode): void {
  localStorage.setItem(STORAGE_KEY, mode)
  apply(resolveTheme(mode, media?.matches ?? false))
}

export function setThemePalette(palette: ThemePaletteId): void {
  localStorage.setItem(PALETTE_KEY, palette)
  apply(resolveTheme(getThemeMode(), media?.matches ?? false))
}

/** Вызывается один раз при старте: применяет сохранённую тему и следит за системной. */
export function initTheme(): void {
  apply(resolveTheme(getThemeMode(), media?.matches ?? false))
  media?.addEventListener('change', () => {
    if (getThemeMode() === 'system') apply(resolveTheme('system', media.matches))
  })
}
