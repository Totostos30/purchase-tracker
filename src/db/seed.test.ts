import { describe, expect, it } from 'vitest'
import { seedCategories } from './seed'

describe('seedCategories', () => {
  it('создаёт 18 встроенных категорий с иконками Lucide', () => {
    const categories = seedCategories()
    expect(categories).toHaveLength(18)
    expect(categories.every((c) => typeof c.icon === 'string' && c.icon.length > 0)).toBe(true)
    expect(categories.every((c) => !('emoji' in c))).toBe(true)
  })

  it('расходы и доходы не путаются', () => {
    const categories = seedCategories()
    expect(categories.filter((c) => c.kind === 'expense')).toHaveLength(14)
    expect(categories.filter((c) => c.kind === 'income')).toHaveLength(4)
  })
})
