/**
 * Журнал ошибок приложения — кольцевой буфер в localStorage.
 *
 * Зачем: если рендер упал и ErrorBoundary показал «Что-то пошло не так»,
 * пользователь должен суметь показать текст ошибки, не подключая отладчик.
 * Журнал небольшой (20 записей), пишется только при сбоях и не содержит
 * данных о покупках — только сообщение и стек.
 */

const KEY = 'pt.errors'
const LIMIT = 20
const MESSAGE_MAX = 500
const STACK_MAX = 2000

export interface ErrorRecord {
  /** когда случилось, timestamp */
  at: number
  /** где: 'render' — ErrorBoundary, 'window' — unhandled rejection */
  where: string
  message: string
  stack?: string
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** Последние ошибки, новые сверху. Битое значение в хранилище = пустой журнал. */
export function readErrors(): ErrorRecord[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is ErrorRecord => {
      if (!item || typeof item !== 'object') return false
      const row = item as Partial<ErrorRecord>
      return typeof row.at === 'number' && typeof row.message === 'string' && row.message.length > 0
    })
  } catch {
    return []
  }
}

export function logError(input: {
  where: string
  message: string
  stack?: string
  at?: number
}): void {
  const record: ErrorRecord = {
    at: input.at ?? Date.now(),
    where: clip(input.where, 80),
    message: clip(input.message.trim() || 'Неизвестная ошибка', MESSAGE_MAX),
  }
  if (input.stack) record.stack = clip(input.stack, STACK_MAX)

  try {
    const next = [record, ...readErrors()].slice(0, LIMIT)
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* приватный режим или переполнение — журнал не критичен */
  }
}

export function clearErrors(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* нечего чистить */
  }
}
