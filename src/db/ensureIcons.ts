import { db } from '@/db/db'
import { migrateIcon } from '@/db/migrate'

/**
 * Приводит старые записи к иконкам: если у категории, копилки или группы
 * нет `icon` (или остался `emoji`), поле заполняется и эмодзи удаляется.
 *
 * Работает при каждом запуске, но трогает только те строки, где это нужно,
 * поэтому миграция выполнится и после импорта старого бэкапа.
 */
export async function ensureIcons(): Promise<number> {
  let changed = 0

  const fix = async (table: 'categories' | 'pots' | 'groups', fallback: string) => {
    const rows = (await db.table(table).toArray()) as { id: string; icon?: string; emoji?: string }[]
    for (const row of rows) {
      const needsWork = !row.icon || 'emoji' in row
      if (!needsWork) continue
      const { emoji, ...rest } = row
      const patch: Record<string, unknown> = { ...rest, icon: migrateIcon(row, fallback).icon }
      await db.table(table).put({ ...patch })
      changed += 1
    }
  }

  await fix('categories', 'tag')
  await fix('pots', 'target')
  await fix('groups', 'receipt')

  return changed
}
