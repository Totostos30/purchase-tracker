import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTO_BACKUP_KEY,
  DEFAULT_AUTO_BACKUP,
  addPeriod,
  isAutoBackupDue,
  nextRunAt,
  readAutoBackupPrefs,
  writeAutoBackupPrefs,
  type AutoBackupPrefs,
} from '@/lib/autoBackup'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

const prefs = (patch: Partial<AutoBackupPrefs> = {}): AutoBackupPrefs => ({
  ...DEFAULT_AUTO_BACKUP,
  ...patch,
})

describe('автосохранение бэкапа', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
  })

  it('по умолчанию выключено, период — неделя', () => {
    expect(readAutoBackupPrefs()).toEqual(DEFAULT_AUTO_BACKUP)
  })

  it('настройки переживают запись и чтение', () => {
    writeAutoBackupPrefs({ enabled: true, period: 'month', lastRunAt: 1_000 })
    expect(readAutoBackupPrefs()).toEqual({ enabled: true, period: 'month', lastRunAt: 1_000 })
  })

  it('битые настройки не ломают приложение', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === AUTO_BACKUP_KEY ? '{не json' : null),
      setItem: () => {},
    })
    expect(readAutoBackupPrefs()).toEqual(DEFAULT_AUTO_BACKUP)
  })

  it('период считается календарно: 31 января + месяц = 28 февраля', () => {
    expect(addPeriod(new Date(2026, 0, 31, 12), 'month')).toEqual(new Date(2026, 1, 28, 12))
    expect(addPeriod(new Date(2026, 0, 15, 10), 'week')).toEqual(new Date(2026, 0, 22, 10))
    expect(addPeriod(new Date(2026, 2, 30, 10), 'day')).toEqual(new Date(2026, 2, 31, 10))
  })

  it('копия нужна, если выключено — нет; без прошлой копии — да', () => {
    expect(isAutoBackupDue(prefs())).toBe(false)
    expect(isAutoBackupDue(prefs({ enabled: true }))).toBe(true)
    expect(nextRunAt(prefs({ enabled: true }))).toBe(0)
    expect(nextRunAt(prefs())).toBeNull()
  })

  it('после копии ждёт выбранный период', () => {
    const lastRunAt = new Date(2026, 0, 31, 12).getTime()
    const active = prefs({ enabled: true, period: 'month', lastRunAt })
    expect(isAutoBackupDue(active, new Date(2026, 1, 27, 12).getTime())).toBe(false)
    expect(isAutoBackupDue(active, new Date(2026, 1, 28, 12).getTime())).toBe(true)
  })

  it('неделя и день считаются от прошлой копии', () => {
    const lastRunAt = new Date(2026, 11, 10, 9).getTime()
    const weekly = prefs({ enabled: true, period: 'week', lastRunAt })
    expect(isAutoBackupDue(weekly, new Date(2026, 11, 16, 9).getTime())).toBe(false)
    expect(isAutoBackupDue(weekly, new Date(2026, 11, 17, 9).getTime())).toBe(true)

    const daily = prefs({ enabled: true, period: 'day', lastRunAt })
    expect(isAutoBackupDue(daily, new Date(2026, 11, 11, 8).getTime())).toBe(false)
    expect(isAutoBackupDue(daily, new Date(2026, 11, 11, 9).getTime())).toBe(true)
  })
})
