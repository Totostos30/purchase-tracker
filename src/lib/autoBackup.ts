import { buildBackup } from '@/lib/backup'
import { backupFileName, markBackupSaved, saveBackupToFolder } from '@/lib/backupFiles'

/**
 * Автосохранение (автоэкспорт) бэкапа.
 *
 * Раз в выбранный период приложение само кладёт JSON в папку бэкапов:
 * в APK — «Документы/Сдача», в вебе — в выбранную папку (иначе сохранить
 * некуда, попытка считается неудачной). Настройки — в localStorage, чтобы
 * переживали «Сбросить данные».
 */

export type AutoBackupPeriod = 'day' | 'week' | 'month'

export interface AutoBackupPrefs {
  enabled: boolean
  period: AutoBackupPeriod
  /** когда последний раз успешно сохранили; null — ещё ни разу */
  lastRunAt: number | null
}

export const AUTO_BACKUP_KEY = 'pt.autoBackup'

export const DEFAULT_AUTO_BACKUP: AutoBackupPrefs = {
  enabled: false,
  period: 'week',
  lastRunAt: null,
}

export const PERIOD_LABELS: Record<AutoBackupPeriod, string> = {
  day: '1 день',
  week: '1 неделя',
  month: '1 месяц',
}

export function periodLabel(period: AutoBackupPeriod): string {
  return PERIOD_LABELS[period]
}

function isPeriod(value: unknown): value is AutoBackupPeriod {
  return value === 'day' || value === 'week' || value === 'month'
}

export function readAutoBackupPrefs(): AutoBackupPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_AUTO_BACKUP }
    const raw = localStorage.getItem(AUTO_BACKUP_KEY)
    if (!raw) return { ...DEFAULT_AUTO_BACKUP }
    const parsed = JSON.parse(raw) as Partial<AutoBackupPrefs>
    return {
      enabled: Boolean(parsed.enabled),
      period: isPeriod(parsed.period) ? parsed.period : DEFAULT_AUTO_BACKUP.period,
      lastRunAt: typeof parsed.lastRunAt === 'number' ? parsed.lastRunAt : null,
    }
  } catch {
    return { ...DEFAULT_AUTO_BACKUP }
  }
}

export function writeAutoBackupPrefs(prefs: AutoBackupPrefs): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify(prefs))
  } catch {
    /* приватный режим — расписание просто не сохранится */
  }
}

/** Следующая дата копии: сдвиг от последней успешной (календарный месяц с клампом) */
export function nextRunAt(prefs: AutoBackupPrefs): number | null {
  if (!prefs.enabled) return null
  if (prefs.lastRunAt === null) return 0
  return addPeriod(new Date(prefs.lastRunAt), prefs.period).getTime()
}

export function addPeriod(base: Date, period: AutoBackupPeriod): Date {
  const next = new Date(base)
  if (period === 'day') {
    next.setDate(next.getDate() + 1)
    return next
  }
  if (period === 'week') {
    next.setDate(next.getDate() + 7)
    return next
  }
  // Месяц: 31 января + месяц → 28/29 февраля, а не 3 марта
  const day = next.getDate()
  next.setDate(1)
  next.setMonth(next.getMonth() + 1)
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(day, lastDay))
  return next
}

export function isAutoBackupDue(prefs: AutoBackupPrefs, now = Date.now()): boolean {
  if (!prefs.enabled) return false
  if (prefs.lastRunAt === null) return true
  return now >= addPeriod(new Date(prefs.lastRunAt), prefs.period).getTime()
}

export interface AutoBackupResult {
  status: 'saved' | 'skipped' | 'failed'
  entries?: number
}

/**
 * Сохранить копию, если пришло время (или force — сразу после включения).
 * При неудаче lastRunAt не двигается: следующая попытка будет при следующем
 * запуске/часе.
 */
export async function runAutoBackup(now = Date.now(), force = false): Promise<AutoBackupResult> {
  const prefs = readAutoBackupPrefs()
  if (!prefs.enabled && !force) return { status: 'skipped' }
  if (!force && !isAutoBackupDue(prefs, now)) return { status: 'skipped' }

  try {
    const backup = await buildBackup()
    const saved = await saveBackupToFolder(
      backupFileName(new Date(now)),
      JSON.stringify(backup, null, 2),
    )
    if (!saved) return { status: 'failed' }
    writeAutoBackupPrefs({ ...prefs, lastRunAt: now })
    markBackupSaved(now)
    return { status: 'saved', entries: backup.stats.entries }
  } catch {
    return { status: 'failed' }
  }
}

let loopStarted = false

/** Фон: первая проверка через 4 с после старта, дальше раз в час */
export function startAutoBackupLoop(onSaved?: (entries: number) => void): void {
  if (loopStarted) return
  loopStarted = true
  const tick = () => {
    void runAutoBackup().then((result) => {
      if (result.status === 'saved' && onSaved) onSaved(result.entries ?? 0)
    })
  }
  window.setTimeout(tick, 4000)
  window.setInterval(tick, 60 * 60 * 1000)
}
