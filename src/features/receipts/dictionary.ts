/**
 * Словарь «продукт → категория». Работает до обучения: по корням слов
 * раскладывает позиции чека по категориям без участия пользователя.
 */

const RULES: { categoryId: string; roots: string[] }[] = [
  {
    categoryId: 'exp-food',
    roots: [
      'молок', 'кефир', 'ряжен', 'сметан', 'творог', 'йогурт', 'сыр', 'масло', 'хлеб', 'батон',
      'булк', 'яйц', 'мяс', 'кур', 'фарш', 'колбас', 'сосис', 'сардель', 'рыб', 'сельд', 'икр',
      'овощ', 'фрукт', 'яблок', 'банан', 'помело', 'апельсин', 'мандарин', 'виноград', 'картоф',
      'помидор', 'огурец', 'лук', 'морков', 'капуст', 'свекл', 'перец', 'баклаж', 'кабач',
      'рис', 'макарон', 'спагет', 'гречк', 'овсян', 'пшен', 'мука', 'сахар', 'соль', 'специ',
      'соус', 'кетчуп', 'майонез', 'горчиц', 'уксус', 'кофе', 'чай', 'сок', 'вода', 'напит',
      'печен', 'печень', 'шоколад', 'конфет', 'вафл', 'пряник', 'торт', 'морож', 'мед',
      'орех', 'семеч', 'сухар', 'чипс', 'пельмен', 'варени', 'котлет', 'бульон', 'суп',
    ],
  },
  { categoryId: 'exp-health', roots: ['аптек', 'таблет', 'витамин', 'пластыр', 'бинт', 'лекарств', 'маск'] },
  { categoryId: 'exp-home', roots: ['мыло', 'шампун', 'паста зубн', 'салфет', 'бумага туалет', 'порошок', 'гель для', 'губк', 'мешк', 'моющ', 'чистящ'] },
  { categoryId: 'exp-phone', roots: ['мтс', 'билайн', 'мегафон', 'теле2', 'интернет', 'связь'] },
]

export function guessCategoryId(name: string): string | undefined {
  const lower = name.toLowerCase()
  for (const rule of RULES) {
    for (const root of rule.roots) {
      if (lower.includes(root)) return rule.categoryId
    }
  }
  return undefined
}

/** Категория для всей покупки: та, что набрала больше всего позиций */
export function dominantCategory(items: { name: string }[]): string {
  const counts = new Map<string, number>()
  for (const item of items) {
    const id = guessCategoryId(item.name)
    if (!id) continue
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  let best = 'exp-other'
  let max = 0
  for (const [id, count] of counts) {
    if (count > max) {
      max = count
      best = id
    }
  }
  return best
}
