import type { Category } from '@/db/types'

type SeedCategory = Omit<Category, 'archived' | 'system'>

/**
 * Стартовые категории. id фиксированные — так на них можно ссылаться в словаре
 * продуктов, тестах и дефолтных правилах, не пересоздавая базу.
 */
export const DEFAULT_CATEGORIES: SeedCategory[] = [
  // Расходы
  { id: 'exp-food', name: 'Продукты', emoji: '🛒', color: '#3f7d58', kind: 'expense', sort: 10 },
  { id: 'exp-cafe', name: 'Кафе и доставка', emoji: '☕', color: '#a4713a', kind: 'expense', sort: 20 },
  { id: 'exp-transport', name: 'Транспорт', emoji: '🚌', color: '#3a6fa4', kind: 'expense', sort: 30 },
  { id: 'exp-home', name: 'Жильё', emoji: '🏠', color: '#6b5a94', kind: 'expense', sort: 40 },
  { id: 'exp-health', name: 'Здоровье', emoji: '💊', color: '#a4483f', kind: 'expense', sort: 50 },
  { id: 'exp-study', name: 'Учёба', emoji: '📚', color: '#4d6b8a', kind: 'expense', sort: 60 },
  { id: 'exp-clothes', name: 'Одежда', emoji: '👕', color: '#8a5a7a', kind: 'expense', sort: 70 },
  { id: 'exp-phone', name: 'Связь и интернет', emoji: '📱', color: '#4a7a7d', kind: 'expense', sort: 80 },
  { id: 'exp-subs', name: 'Подписки', emoji: '🎬', color: '#7a6a3a', kind: 'expense', sort: 90 },
  { id: 'exp-fun', name: 'Развлечения', emoji: '🎲', color: '#8a4a4a', kind: 'expense', sort: 100 },
  { id: 'exp-gifts', name: 'Подарки', emoji: '🎁', color: '#9a5a3a', kind: 'expense', sort: 110 },
  { id: 'exp-other', name: 'Прочее', emoji: '✨', color: '#777f78', kind: 'expense', sort: 120 },

  // Доходы
  { id: 'inc-scholarship', name: 'Стипендия', emoji: '🎓', color: '#2f7d5a', kind: 'income', sort: 10 },
  { id: 'inc-parents', name: 'От родителей', emoji: '👨‍👩‍👦', color: '#3a6fa4', kind: 'income', sort: 20 },
  { id: 'inc-job', name: 'Подработка', emoji: '🛠️', color: '#7a6a3a', kind: 'income', sort: 30 },
  { id: 'inc-other', name: 'Другой доход', emoji: '💰', color: '#4a7a7d', kind: 'income', sort: 40 },
]

export function seedCategories(): Category[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c, archived: 0, system: true }))
}
