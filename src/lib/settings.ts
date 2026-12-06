/**
 * Локальные настройки, которым не нужна база: ключ OCR.
 * Храним в localStorage — это не секрет уровня банка, но и в код не зашиваем.
 */

const OCR_KEY_STORAGE = 'pt.ocrKey'
export const DEMO_OCR_KEY = 'helloworld'

export function getOcrKey(): string {
  return localStorage.getItem(OCR_KEY_STORAGE) ?? DEMO_OCR_KEY
}

export function setOcrKey(value: string): void {
  const trimmed = value.trim()
  if (!trimmed) localStorage.removeItem(OCR_KEY_STORAGE)
  else localStorage.setItem(OCR_KEY_STORAGE, trimmed)
}

export function usingDemoOcrKey(): boolean {
  return getOcrKey() === DEMO_OCR_KEY
}

/**
 * Показывать ли инструменты разработчика (демо-данные, очистка).
 * В дев-сборке — всегда; в собранной PWA — только по адресу `?dev=1`,
 * чтобы можно было проверить приложение на телефоне без дев-сервера.
 */
export function showDevTools(): boolean {
  if (import.meta.env.DEV) return true
  try {
    return new URLSearchParams(window.location.search).get('dev') === '1'
  } catch {
    return false
  }
}
