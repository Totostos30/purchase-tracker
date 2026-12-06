import { db } from '@/db/db'
import { DEFAULT_CATEGORIES, seedCategories } from '@/db/seed'

/**
 * Добавляет недостающие встроенные категории.
 *
 * Нужно, когда в новой версии появляются категории (например, «Уход и косметика»,
 * «Бытовые средства»): у существующих пользователей база уже создана, поэтому
 * `populate` не сработает. Существующие категории не трогаем — только до добавляем.
 */
export async function ensureSeedCategories(): Promise<number> {
  const existing = new Set((await db.categories.toArray()).map((category) => category.id))
  const missing = seedCategories().filter(
    (category) => !existing.has(category.id) && DEFAULT_CATEGORIES.some((seed) => seed.id === category.id),
  )
  if (missing.length === 0) return 0
  await db.categories.bulkAdd(missing)
  return missing.length
}
