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

/* ------------------------- движок распознавания ------------------------- */

/** auto — облако, при неудаче локально; cloud — только облако; local — только Tesseract */
export type OcrEngineMode = 'auto' | 'cloud' | 'local'
const OCR_ENGINE_STORAGE = 'pt.ocrEngine'

export function getOcrEngine(): OcrEngineMode {
  const value = localStorage.getItem(OCR_ENGINE_STORAGE)
  return value === 'cloud' || value === 'local' ? value : 'auto'
}

export function setOcrEngine(mode: OcrEngineMode): void {
  localStorage.setItem(OCR_ENGINE_STORAGE, mode)
}

export const OCR_ENGINE_LABELS: Record<OcrEngineMode, string> = {
  auto: 'Авто',
  cloud: 'Облако',
  local: 'На телефоне',
}
