import type { Category } from '@/db/types'

type SeedCategory = Omit<Category, 'archived' | 'system'>

/**
 * Стартовые категории. id фиксированные — так на них можно ссылаться в словаре
 * продуктов, тестах и дефолтных правилах, не пересоздавая базу.
 *
 * `icon` — имя иконки Lucide (см. `src/ui/Icon.tsx`), эмодзи в приложении не используются.
 */
export const DEFAULT_CATEGORIES: SeedCategory[] = [
  // Расходы
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 10 },
  { id: 'exp-cafe', name: 'Кафе и доставка', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 20 },
  { id: 'exp-transport', name: 'Транспорт', icon: 'bus', color: '#3a6fa4', kind: 'expense', sort: 30 },
  { id: 'exp-home', name: 'Жильё', icon: 'house', color: '#6b5a94', kind: 'expense', sort: 40 },
  { id: 'exp-health', name: 'Здоровье', icon: 'heart-pulse', color: '#a4483f', kind: 'expense', sort: 50 },
  { id: 'exp-care', name: 'Уход и косметика', icon: 'brush', color: '#a4578a', kind: 'expense', sort: 55 },
  { id: 'exp-household', name: 'Бытовые средства', icon: 'spray-can', color: '#5f7d8a', kind: 'expense', sort: 57 },
  { id: 'exp-study', name: 'Учёба', icon: 'book-open', color: '#4d6b8a', kind: 'expense', sort: 60 },
  { id: 'exp-clothes', name: 'Одежда', icon: 'shirt', color: '#8a5a7a', kind: 'expense', sort: 70 },
  { id: 'exp-phone', name: 'Связь и интернет', icon: 'smartphone', color: '#4a7a7d', kind: 'expense', sort: 80 },
  { id: 'exp-subs', name: 'Подписки', icon: 'clapperboard', color: '#7a6a3a', kind: 'expense', sort: 90 },
  { id: 'exp-fun', name: 'Развлечения', icon: 'gamepad-2', color: '#8a4a4a', kind: 'expense', sort: 100 },
  { id: 'exp-gifts', name: 'Подарки', icon: 'gift', color: '#9a5a3a', kind: 'expense', sort: 110 },
  { id: 'exp-other', name: 'Прочее', icon: 'sparkles', color: '#777f78', kind: 'expense', sort: 120 },

  // Доходы
  { id: 'inc-scholarship', name: 'Стипендия', icon: 'graduation-cap', color: '#2f7d5a', kind: 'income', sort: 10 },
  { id: 'inc-parents', name: 'От родителей', icon: 'users', color: '#3a6fa4', kind: 'income', sort: 20 },
  { id: 'inc-job', name: 'Подработка', icon: 'briefcase', color: '#7a6a3a', kind: 'income', sort: 30 },
  { id: 'inc-other', name: 'Другой доход', icon: 'money', color: '#4a7a7d', kind: 'income', sort: 40 },
]

export function seedCategories(): Category[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c, archived: 0, system: true }))
}
