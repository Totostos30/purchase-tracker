import { describe, expect, it } from 'vitest'
import { guessCategoryId } from './dictionary'

describe('словарь продуктов: уход и быт', () => {
  it('косметика и уход — отдельная категория', () => {
    expect(guessCategoryId('Дезодорант 379')).toBe('exp-care')
    expect(guessCategoryId('Гель для душа 140')).toBe('exp-care')
    expect(guessCategoryId('Шампунь Clear')).toBe('exp-care')
    expect(guessCategoryId('Зубная паста Colgate')).toBe('exp-care')
  })

  it('бытовые средства — отдельная категория', () => {
    expect(guessCategoryId('БУМАГА ТУАЛЕТ. ВЕЙРО')).toBe('exp-household')
    expect(guessCategoryId('Средство для мытья посуды')).toBe('exp-household')
    expect(guessCategoryId('Порошок стиральный')).toBe('exp-household')
    expect(guessCategoryId('Пакеты для мусора')).toBe('exp-household')
  })

  it('еда и лекарства остаются на своих местах', () => {
    expect(guessCategoryId('Молоко 3,2%')).toBe('exp-food')
    expect(guessCategoryId('Витамин D')).toBe('exp-health')
  })
})
