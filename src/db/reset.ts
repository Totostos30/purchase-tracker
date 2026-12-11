import { db } from '@/db/db'
import { seedCategories } from '@/db/seed'

/**
 * «Сбросить данные»: удаляет всё, что пользователь накопил, и возвращает
 * встроенные категории — приложение снова как после установки, но без
 * переустановки и без потери настроек (тема, валюта, ключ провайдера).
 *
 * Фото чеков и кэш ответов модели тоже исчезают: это производное от данных.
 */

export interface ResetResult {
  /** сколько записей удалено */
  entries: number
  /** сколько фото чеков удалено */
  photos: number
  /** сколько категорий вернулось (встроенный набор) */
  categories: number
}

export async function resetAllData(): Promise<ResetResult> {
  const [entries, photos] = await Promise.all([db.entries.count(), db.photos.count()])
  const categories = seedCategories()

  await db.transaction(
    'rw',
    [
      db.entries,
      db.categories,
      db.groups,
      db.pots,
      db.loans,
      db.receipts,
      db.receiptItems,
      db.productAliases,
      db.photos,
      db.thumbnails,
      db.familyMembers,
      db.familyShares,
      db.regulars,
      db.aiCache,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.entries.clear(),
        db.categories.clear(),
        db.groups.clear(),
        db.pots.clear(),
        db.loans.clear(),
        db.receipts.clear(),
        db.receiptItems.clear(),
        db.productAliases.clear(),
        db.photos.clear(),
        db.thumbnails.clear(),
        db.familyMembers.clear(),
        db.familyShares.clear(),
        db.regulars.clear(),
        db.aiCache.clear(),
        db.settings.clear(),
      ])
      await db.categories.bulkAdd(categories)
    },
  )

  return { entries, photos, categories: categories.length }
}
