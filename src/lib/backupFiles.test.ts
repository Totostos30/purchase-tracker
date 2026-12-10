import { describe, expect, it } from 'vitest'
import { backupFileName, backupLabel, humanFileSize } from '@/lib/backupFiles'

describe('файлы бэкапов', () => {
  it('имя файла содержит дату и время', () => {
    const name = backupFileName(new Date(2026, 11, 10, 21, 5))
    expect(name).toBe('backup-2026-12-10-2105.json')
  })

  it('подпись собирается из имени, а чужое имя не ломает список', () => {
    expect(backupLabel('backup-2026-12-10-2105.json')).toBe('10.12.2026, 21:05')
    expect(backupLabel('старый-файл.json')).toBe('старый-файл.json')
  })

  it('размер файла читается по-человечески', () => {
    expect(humanFileSize(undefined)).toBe('')
    expect(humanFileSize(900)).toBe('900 Б')
    expect(humanFileSize(20 * 1024)).toBe('20 КБ')
    expect(humanFileSize(1.5 * 1024 * 1024)).toBe('1,5 МБ')
  })
})
