import { AI_KEY_FROM_ENV, AI_MODEL_FROM_ENV } from '@/config/ai'

/**
 * Настройки, которым не нужна база: ключ и модель для распознавания чеков.
 * Ключ из `.env.local` — запасной вариант; введённый в приложении важнее.
 */

const AI_KEY_STORAGE = 'pt.aiKey'
const AI_MODEL_STORAGE = 'pt.aiModel'

/** Ключ: сначала сохранённый в приложении, потом из файла */
export function getAiKey(): string {
  const stored = localStorage.getItem(AI_KEY_STORAGE)?.trim()
  if (stored) return stored
  return AI_KEY_FROM_ENV
}

export function setAiKey(value: string): void {
  const trimmed = value.trim()
  if (!trimmed) localStorage.removeItem(AI_KEY_STORAGE)
  else localStorage.setItem(AI_KEY_STORAGE, trimmed)
}

/** Откуда взялся ключ — для подписи в настройках */
export function aiKeySource(): 'settings' | 'file' | 'none' {
  if (localStorage.getItem(AI_KEY_STORAGE)?.trim()) return 'settings'
  if (AI_KEY_FROM_ENV) return 'file'
  return 'none'
}

/** Модель: сохранённая, затем из файла, иначе пусто — найдём через /models */
export function getAiModel(): string {
  return localStorage.getItem(AI_MODEL_STORAGE)?.trim() || AI_MODEL_FROM_ENV
}

export function setAiModel(value: string): void {
  const trimmed = value.trim()
  if (!trimmed) localStorage.removeItem(AI_MODEL_STORAGE)
  else localStorage.setItem(AI_MODEL_STORAGE, trimmed)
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
