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
