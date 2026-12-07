import { beforeEach, describe, expect, it } from 'vitest'
import {
  activeProvider,
  clearProvider,
  draftFrom,
  emptyDraft,
  RECOMMENDED,
  saveProvider,
  validateDraft,
  type ProviderDraft,
} from '@/lib/providers'

/** В node-окружении localStorage нет — подкладываем простое хранилище */
class MemoryStorage implements Storage {
  private data = new Map<string, string>()

  get length(): number {
    return this.data.size
  }

  clear(): void {
    this.data.clear()
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.data.delete(key)
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

function draft(overrides: Partial<ProviderDraft> = {}): ProviderDraft {
  return {
    ...emptyDraft(),
    id: 'anymodel',
    baseUrl: 'https://anymodel.org/v1',
    apiKey: 'sk-test',
    ...overrides,
  }
}

describe('провайдер распознавания (один)', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    })
    localStorage.clear()
  })

  it('пустая форма просит ID и заполняет рекомендуемые токены', () => {
    const empty = emptyDraft()
    expect(empty.id).toBe('')
    expect(empty.model.id).toBe('')
    expect(empty.model.contextTokens).toBe(RECOMMENDED.contextTokens)
    expect(empty.model.maxInputTokens).toBe(RECOMMENDED.maxInputTokens)
    expect(empty.model.maxOutputTokens).toBe(RECOMMENDED.maxOutputTokens)
  })

  it('проверяет обязательные поля', () => {
    expect(validateDraft(draft({ id: '' }))).toMatch(/ID/)
    expect(validateDraft(draft({ baseUrl: 'ftp://x' }))).toMatch(/http/)
    expect(validateDraft(draft({ baseUrl: 'не адрес' }))).toMatch(/адрес/)
    expect(validateDraft(draft({ apiKey: '  ' }))).toMatch(/ключ/)
    expect(validateDraft(draft({ model: { ...emptyDraft().model, contextTokens: 0 } }))).toMatch(/контекст/)
  })

  it('сохраняет единственного провайдера', () => {
    const provider = saveProvider(draft({ type: 'anthropic', model: { ...emptyDraft().model, id: 'claude-3' } }))
    expect(provider.id).toBe('anymodel')
    expect(provider.type).toBe('anthropic')
    expect(activeProvider()?.id).toBe('anymodel')
  })

  it('нормализует адрес без хвостового слэша', () => {
    const provider = saveProvider(draft({ baseUrl: 'https://example.com/v1///' }))
    expect(provider.baseUrl).toBe('https://example.com/v1')
  })

  it('повторное сохранение перезаписывает, а не добавляет второго', () => {
    saveProvider(draft())
    saveProvider(draft({ apiKey: 'sk-new' }))
    expect(activeProvider()?.apiKey).toBe('sk-new')
    expect(JSON.parse(localStorage.getItem('pt.provider') ?? '{}').id).toBe('anymodel')
  })

  it('удаление очищает провайдера', () => {
    saveProvider(draft())
    clearProvider()
    expect(activeProvider()).toBeNull()
  })

  it('draftFrom восстанавливает форму из сохранённого', () => {
    saveProvider(draft({ model: { ...emptyDraft().model, id: 'model-1' } }))
    const restored = draftFrom(activeProvider())
    expect(restored.id).toBe('anymodel')
    expect(restored.model.id).toBe('model-1')
  })

  it('битые данные в хранилище не ломают приложение', () => {
    localStorage.setItem('pt.provider', '{"id":123}')
    expect(activeProvider()).toBeNull()
  })
})
