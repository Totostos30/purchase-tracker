import { describe, expect, it } from 'vitest'
import { EMOJI_TO_ICON, migrateIcon } from './migrate'

describe('миграция эмодзи → иконки', () => {
  it('знает старые эмодзи категорий', () => {
    expect(EMOJI_TO_ICON['🛒']).toBe('shopping-cart')
    expect(EMOJI_TO_ICON['☕']).toBe('coffee')
    expect(EMOJI_TO_ICON['🎓']).toBe('graduation-cap')
    expect(EMOJI_TO_ICON['💰']).toBe('money')
  })

  it('переводит запись и убирает эмодзи', () => {
    const row = migrateIcon({ id: 'p1', emoji: '🎯' }, 'target') as Record<string, unknown>
    expect(row.icon).toBe('target')
    expect('emoji' in row).toBe(false)
  })

  it('неизвестный эмодзи заменяется запасной иконкой', () => {
    const row = migrateIcon({ emoji: '🍍' }, 'tag') as Record<string, unknown>
    expect(row.icon).toBe('tag')
  })

  it('уже переведённые записи не ломает', () => {
    const row = migrateIcon({ icon: 'house', emoji: '🏠' }, 'tag') as Record<string, unknown>
    expect(row.icon).toBe('house')
    expect('emoji' in row).toBe(false)
  })
})
