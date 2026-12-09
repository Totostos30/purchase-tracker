import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '@/db/db'
import { documentToParsed, fetchReceiptByQr, fnsErrorMessage, fnsLogin, FnsError } from '@/features/fns/client'
import { clearFnsSession, readFnsSettings, writeFnsSettings } from '@/features/fns/config'
class Storage {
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

const QR = 't=20260115T1430&s=1250.00&fn=9999078900012345&i=12345&fp=1234567890&n=1'

const RECEIPT = {
  document: {
    receipt: {
      dateTime: '2026-01-15T14:30:00',
      totalSum: 125000,
      user: 'ООО «Пример»',
      items: [
        { name: 'Молоко 2.5% 1л', price: 8990, quantity: 1, sum: 8990 },
        { name: 'Хлеб', price: 5990, quantity: 2, sum: 11980 },
      ],
    },
  },
}

describe('ФНС: клиент', () => {
  beforeEach(async () => {
    Object.defineProperty(globalThis, 'localStorage', { value: new Storage(), configurable: true, writable: true })
    writeFnsSettings({ inn: '770123456789', clientSecret: 'secret' })
    clearFnsSession()
    await db.fnsCache.clear()
    vi.restoreAllMocks()
  })

  it('входит и сохраняет сессию, не сохраняя пароль', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ sessionId: 's1:uuid', refresh_token: 'r1' }), { status: 200 })),
    )

    await fnsLogin('770123456789', 'пароль')
    const settings = readFnsSettings()
    expect(settings.sessionId).toBe('s1:uuid')
    expect(settings.refreshToken).toBe('r1')
    expect(JSON.stringify(settings)).not.toContain('пароль')
  })

  it('обновляет сессию при 401 и повторяет запрос', async () => {
    writeFnsSettings({ sessionId: 'old', refreshToken: 'refresh' })

    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        if (String(url).includes('/v2/mobile/users/refresh')) {
          return new Response(JSON.stringify({ sessionId: 'new', refresh_token: 'r2' }), { status: 200 })
        }
        if (String(url).endsWith('/v2/ticket')) {
          const sessionHeader = (init?.headers as Record<string, string> | undefined)?.sessionId
          if (sessionHeader === 'old') return new Response('{}', { status: 401 })
          return new Response(JSON.stringify({ id: 't1', status: 0 }), { status: 200 })
        }
        return new Response(JSON.stringify(RECEIPT), { status: 200 })
      }),
    )

    const result = await fetchReceiptByQr(QR, { delaysMs: [0] })
    expect(result.parsed.items).toHaveLength(2)
    expect(result.parsed.totalCents).toBe(125000)
    expect(calls.some((call) => call.includes('/v2/mobile/users/refresh'))).toBe(true)
  })

  it('возвращает кэш без повторных запросов', async () => {
    writeFnsSettings({ sessionId: 's', refreshToken: 'r' })
    await db.fnsCache.put({ key: '9999078900012345-12345-1234567890', payload: JSON.stringify(RECEIPT), createdAt: Date.now() })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchReceiptByQr(QR)
    expect(result.parsed.totalCents).toBe(125000)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('переводит ответ ФНС в позиции и предупреждает о расхождении', () => {
    const parsed = documentToParsed(RECEIPT, {
      date: '2026-01-15',
      sumCents: 125000,
      fn: '9999078900012345',
      fd: '12345',
      fp: '1234567890',
      operation: 1,
      raw: QR,
      key: 'k',
    })

    expect(parsed.date).toBe('2026-01-15')
    expect(parsed.items[0]?.name).toBe('Молоко 2.5% 1л')
    expect(parsed.items[1]?.qty).toBe(2)
    expect(parsed.warnings).toHaveLength(1) // 8990 + 11980 ≠ 125000
  })

  it('объясняет ошибки по-русски', () => {
    expect(fnsErrorMessage(new FnsError('notfound', 'x'))).toContain('ещё не дошёл')
    expect(fnsErrorMessage(new FnsError('session', 'x'))).toContain('войдите заново')
    expect(fnsErrorMessage(new Error('raw'))).toBe('Не удалось проверить чек. Попробуйте позже')
  })
})
