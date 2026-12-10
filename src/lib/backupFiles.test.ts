import { describe, expect, it } from 'vitest'
import {
  backupFileFilter,
  backupFileName,
  backupLabel,
  humanFileSize,
  importCopyName,
} from '@/lib/backupFiles'

describe('файлы бэкапов', () => {
  it('имя файла содержит дату и время', () => {
    const name = backupFileName(new Date(2026, 11, 10, 21, 5))
    expect(name).toBe('backup-2026-12-10-2105.json')
  })

  it('подпись собирается из имени, а чужое имя не ломает список', () => {
    expect(backupLabel('backup-2026-12-10-2105.json')).toBe('10.12.2026, 21:05')
    expect(backupLabel('purchase-tracker-2026-12-10.json')).toBe('10.12.2026')
    expect(backupLabel('старый-файл.json')).toBe('старый-файл.json')
  })

  it('в папку бэкапов попадают и старые имена purchase-tracker', () => {
    expect(backupFileFilter('backup-2026-12-10-2105.json')).toBe(true)
    expect(backupFileFilter('purchase-tracker-2026-12-10.json')).toBe(true)
    expect(backupFileFilter('photo.jpg')).toBe(false)
  })

  it('копия импортированного файла получает наше имя', () => {
    expect(importCopyName('backup-2026-12-10-2105.json')).toBe('backup-2026-12-10-2105.json')
    expect(importCopyName('purchase-tracker-2026-12-10.json')).toBe('purchase-tracker-2026-12-10.json')
    expect(importCopyName('мой-бэкап.json')).toMatch(/^backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/)
    expect(importCopyName('/storage/emulated/0/Download/backup-2026-12-10-2105.json')).toBe(
      'backup-2026-12-10-2105.json',
    )
  })

  it('размер файла читается по-человечески', () => {
    expect(humanFileSize(undefined)).toBe('')
    expect(humanFileSize(900)).toBe('900 Б')
    expect(humanFileSize(20 * 1024)).toBe('20 КБ')
    expect(humanFileSize(1.5 * 1024 * 1024)).toBe('1,5 МБ')
  })
})
