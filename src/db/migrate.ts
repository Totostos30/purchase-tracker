/**
 * Переход с эмодзи на иконки Lucide.
 *
 * Данные хранят имя иконки строкой (`icon`), а старое поле `emoji` удаляется.
 * Соответствие нужно, чтобы у уже существующих категорий, копилок и групп
 * остались осмысленные значки после обновления.
 */
export const EMOJI_TO_ICON: Record<string, string> = {
  // категории расходов
  '🛒': 'shopping-cart',
  '🛍️': 'shopping-cart',
  '☕': 'coffee',
  '🍔': 'coffee',
  '🍞': 'shopping-cart',
  '🥗': 'shopping-cart',
  '🥛': 'shopping-cart',
  '🚌': 'bus',
  '🚕': 'bus',
  '🚆': 'bus',
  '⛽': 'bus',
  '🚲': 'bike',
  '✈️': 'plane',
  '🏠': 'house',
  '🛋️': 'house',
  '💡': 'house',
  '🧹': 'house',
  '🧺': 'shopping-cart',
  '🔧': 'briefcase',
  '💊': 'heart-pulse',
  '🦷': 'heart-pulse',
  '🏥': 'heart-pulse',
  '🧴': 'heart-pulse',
  '🏋️': 'heart-pulse',
  '💇': 'heart-pulse',
  '📚': 'book-open',
  '✏️': 'book-open',
  '💻': 'laptop',
  '🎧': 'headphones',
  '🎓': 'graduation-cap',
  '🖨️': 'laptop',
  '👕': 'shirt',
  '👟': 'shirt',
  '🧥': 'shirt',
  '👓': 'shirt',
  '💍': 'gift',
  '🎒': 'shirt',
  '📱': 'smartphone',
  '🌐': 'smartphone',
  '🎬': 'clapperboard',
  '🎮': 'gamepad-2',
  '🎲': 'gamepad-2',
  '🎟️': 'clapperboard',
  '🎁': 'gift',
  '🌹': 'gift',
  '🐱': 'cat',
  '🍺': 'pizza',
  '🎨': 'palette',
  '✨': 'sparkles',
  '💰': 'money',
  '💳': 'money',
  '📈': 'money',
  '🏦': 'money',
  '👨‍👩‍👦': 'users',
  '👪': 'users',
  '🛠️': 'briefcase',
  '🍲': 'cooking-pot',
  '🎉': 'party-popper',
  '🍕': 'pizza',
  '🌴': 'palmtree',
  '🎯': 'target',
  '🗂': 'receipt',
  '🗂️': 'receipt',
  '🧾': 'receipt',
}

/** Запись с любым набором полей → та же запись с `icon` и без `emoji` */
export function migrateIcon<T extends { icon?: string; emoji?: string }>(
  row: T,
  fallback: string,
): Omit<T, 'emoji'> {
  const { emoji, ...rest } = row
  const icon = typeof rest.icon === 'string' && rest.icon.length > 0
    ? rest.icon
    : (emoji ? EMOJI_TO_ICON[emoji] ?? fallback : fallback)
  return { ...rest, icon }
}
