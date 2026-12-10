import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Хранилище в памяти: в node нет localStorage */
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

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true,
  })
  // Модуль валюты применяет сохранённое значение при импорте — берём свежий
  vi.resetModules()
})

describe('валюта', () => {
  it('по умолчанию рубль', async () => {
    const { currencySymbol, currencyCode, findCurrency } = await import('@/lib/currency')
    expect(currencyCode()).toBe('RUB')
    expect(currencySymbol()).toBe('₽')
    expect(findCurrency(null).code).toBe('RUB')
    expect(findCurrency('нет такой').code).toBe('RUB')
  })

  it('переключение меняет символ и запоминается', async () => {
    const { setCurrency, currencySymbol, currencyCode, useCurrencyStore } = await import('@/lib/currency')
    setCurrency('USD')
    expect(currencySymbol()).toBe('$')
    expect(currencyCode()).toBe('USD')
    // Стор — то, из чего рисуется интерфейс
    expect(useCurrencyStore.getState().code).toBe('USD')
    expect(localStorage.getItem('pt.currency')).toBe('USD')
  })

  it('сохранённый код применяется до первого рендера', async () => {
    localStorage.setItem('pt.currency', 'EUR')
    const { currencySymbol } = await import('@/lib/currency')
    expect(currencySymbol()).toBe('€')
  })

  it('неизвестный сохранённый код не ломает приложение', async () => {
    localStorage.setItem('pt.currency', 'XYZ')
    const { currencyCode, currencySymbol } = await import('@/lib/currency')
    expect(currencyCode()).toBe('RUB')
    expect(currencySymbol()).toBe('₽')
  })

  it('форматтер суммы берёт символ из валюты', async () => {
    const { setCurrency } = await import('@/lib/currency')
    const { formatMoney } = await import('@/lib/money')
    setCurrency('KZT')
    // Между тысячами — неразрывный пробел, как в остальных суммах приложения
    expect(formatMoney(123_456)).toBe('1\u00a0234,56\u00a0₸')
    setCurrency('RUB')
  })

  it('у каждой валюты уникальный код и заполнены поля', async () => {
    const { CURRENCIES } = await import('@/lib/currency')
    expect(CURRENCIES.length).toBeGreaterThanOrEqual(16)
    expect(new Set(CURRENCIES.map((item) => item.code)).size).toBe(CURRENCIES.length)
    for (const item of CURRENCIES) {
      expect(item.code).toMatch(/^[A-Z]{3}$/)
      expect(item.symbol.length).toBeGreaterThan(0)
      expect(item.title.length).toBeGreaterThan(0)
    }
  })
})
