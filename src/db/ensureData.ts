import { db } from '@/db/db'
import { DEFAULT_CATEGORIES, seedCategories } from '@/db/seed'
import { migrateIcon } from '@/db/migrate'

/**
 * Один проход при запуске: недостающие встроенные категории и иконки Lucide.
 * Раньше это были две отдельные операции, каждая со своей транзакцией —
 * объединение экономит время холодного старта.
 */
export async function ensureData(): Promise<{ categories: number; icons: number }> {
  return db.transaction('rw', [db.categories, db.pots, db.groups], async () => {
    let added = 0
    let icons = 0

    const existing = new Set((await db.categories.toArray()).map((category) => category.id))
    const missing = seedCategories().filter(
      (category) =>
        !existing.has(category.id) && DEFAULT_CATEGORIES.some((seed) => seed.id === category.id),
    )
    if (missing.length) {
      await db.categories.bulkAdd(missing)
      added = missing.length
    }

    const fix = async (table: 'categories' | 'pots' | 'groups', fallback: string) => {
      const rows = (await db.table(table).toArray()) as { id: string; icon?: string; emoji?: string }[]
      for (const row of rows) {
        const needsWork = !row.icon || String(row.icon).length === 0 || Boolean((row as { emoji?: string }).emoji)
        if (!needsWork) continue
        const migrated = migrateIcon(row, fallback)
        await db.table(table).update(row.id, { icon: migrated.icon })
        const withEmoji = row as { emoji?: string }
        if (withEmoji.emoji) await db.table(table).update(row.id, { emoji: undefined })
        icons += 1
      }
    }

    await fix('categories', 'tag')
    await fix('pots', 'target')
    await fix('groups', 'receipt')

    return { categories: added, icons }
  })
}
