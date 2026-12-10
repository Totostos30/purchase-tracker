import { describe, expect, it } from 'vitest'
import { buildId, planRefresh } from '@/lib/buildRefresh'

describe('смена сборки APK', () => {
  it('идентификатор сборки — версия и коммит', () => {
    expect(buildId('1.8.0', 'abc1234')).toBe('1.8.0|abc1234')
  })

  it('в браузере ничего не чистим', () => {
    expect(planRefresh('1.7.4|old', '1.8.0|new', false)).toEqual({ remember: false, reload: false })
    expect(planRefresh(null, '1.8.0|new', false)).toEqual({ remember: false, reload: false })
  })

  it('первый запуск после установки: только запомнить сборку', () => {
    expect(planRefresh(null, '1.8.0|new', true)).toEqual({ remember: true, reload: false })
  })

  it('та же сборка — ничего не делаем', () => {
    expect(planRefresh('1.8.0|new', '1.8.0|new', true)).toEqual({ remember: false, reload: false })
  })

  it('сборка сменилась — чистим кэши и перезагружаемся один раз', () => {
    expect(planRefresh('1.7.4|old', '1.8.0|new', true)).toEqual({ remember: true, reload: true })
  })
})
