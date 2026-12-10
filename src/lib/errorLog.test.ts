import { beforeEach, describe, expect, it } from 'vitest'
import { clearErrors, logError, readErrors } from '@/lib/errorLog'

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
})

describe('журнал ошибок', () => {
  it('пишет новые записи сверху и читает их обратно', () => {
    logError({ where: 'render', message: 'Упал рендер', at: 1 })
    logError({ where: 'window.error', message: 'Упал обработчик', at: 2 })

    const errors = readErrors()
    expect(errors).toHaveLength(2)
    expect(errors[0]?.message).toBe('Упал обработчик')
    expect(errors[1]?.where).toBe('render')
  })

  it('хранит только 20 последних записей', () => {
    for (let index = 0; index < 25; index += 1) {
      logError({ where: 'render', message: `ошибка ${index}`, at: index })
    }
    const errors = readErrors()
    expect(errors).toHaveLength(20)
    expect(errors[0]?.at).toBe(24)
    expect(errors[19]?.at).toBe(5)
  })

  it('обрезает длинные сообщения и стек', () => {
    logError({ where: 'render', message: 'х'.repeat(900), stack: 's'.repeat(5000) })
    const [error] = readErrors()
    expect(error!.message.length).toBeLessThanOrEqual(501)
    expect(error!.stack!.length).toBeLessThanOrEqual(2001)
  })

  it('битое значение в хранилище не ломает чтение', () => {
    localStorage.setItem('pt.errors', 'не json')
    expect(readErrors()).toEqual([])
    localStorage.setItem('pt.errors', JSON.stringify([{ at: 1 }, null, { message: '' }]))
    expect(readErrors()).toEqual([])
  })

  it('очистка убирает журнал', () => {
    logError({ where: 'render', message: 'ошибка' })
    clearErrors()
    expect(readErrors()).toEqual([])
  })
})
