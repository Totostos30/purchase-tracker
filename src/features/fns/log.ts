/** Журнал обращений к ФНС: видно в настройках, в логах и можно пересказать без adb. */

export interface FnsLogEntry {
  at: number
  message: string
}

const KEY = 'pt.fnsLog'
const LIMIT = 40
let memory: FnsLogEntry[] = []

function read(): FnsLogEntry[] {
  if (memory.length > 0) return memory
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as FnsLogEntry[]) : []
  } catch {
    return []
  }
}

/** Записать шаг обмена с ФНС (без персональных данных) */
export function fnsLog(message: string): void {
  const entry: FnsLogEntry = { at: Date.now(), message: message.slice(0, 300) }
  const next = [...read(), entry].slice(-LIMIT)
  memory = next

  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* приватный режим */
  }

  try {
    console.info('[fns]', entry.message)
  } catch {
    /* консоли нет */
  }
}

export function readFnsLog(): FnsLogEntry[] {
  return read()
}

export function clearFnsLog(): void {
  memory = []
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ничего */
  }
}
