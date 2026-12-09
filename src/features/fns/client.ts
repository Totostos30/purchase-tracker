import { db } from '@/db/db'
import { parseFnsQr, type QrReceipt } from '@/features/receipts/qr'
import type { ParsedItem, ParsedReceipt } from '@/features/receipts/parse'
import { readFnsSettings, writeFnsSettings } from '@/features/fns/config'

/**
 * Адаптер неофициального API «Проверки чеков» ФНС.
 *
 * Всё общение с ФНС живёт только здесь: если API изменится или появится
 * официальное, останется заменить этот файл. Запросы идут из приложения,
 * данные (ИНН, client_secret) вводит сам пользователь в настройках.
 */

export const FNS_HOST = 'https://irkkt-mobile.nalog.ru:8888'

/** Паузы между попытками: свежий чек появляется в базе ФНС не сразу */
const RETRY_DELAYS_MS = [0, 5_000, 15_000, 30_000]

export type FnsErrorCode = 'auth' | 'session' | 'notfound' | 'network' | 'limit' | 'invalid' | 'server' | 'config'

export class FnsError extends Error {
  code: FnsErrorCode

  constructor(code: FnsErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/** Понятный текст для пользователя: сырые ошибки API не показываем */
export function fnsErrorMessage(error: unknown): string {
  if (error instanceof FnsError) {
    switch (error.code) {
      case 'auth':
      case 'session':
        return 'Сессия ФНС истекла — войдите заново в настройках'
      case 'notfound':
        return 'Чек ещё не дошёл до ФНС. Попробуйте через несколько минут'
      case 'limit':
        return 'ФНС ограничила запросы. Попробуйте позже'
      case 'invalid':
        return 'Не удалось прочитать QR-код, отсканируйте заново'
      case 'config':
        return 'Заполните данные ФНС в настройках: ИНН и client_secret'
      case 'network':
        return 'Сервис ФНС недоступен, попробуйте позже'
      default:
        return 'Не удалось проверить чек. Попробуйте позже'
    }
  }
  return 'Не удалось проверить чек. Попробуйте позже'
}

/* ------------------------------- HTTP -------------------------------- */

function headers(useSession = false): Record<string, string> {
  const settings = readFnsSettings()
  const main: Record<string, string> = {
    'Device-OS': settings.deviceOs,
    'Device-Id': settings.deviceId,
    clientVersion: settings.clientVersion,
    Accept: '*/*',
    'Accept-Language': 'ru-RU;q=1',
    'User-Agent': `billchecker/${settings.clientVersion} (iPhone; iOS 17.5.1; Scale/3.00)`,
    'Content-Type': 'application/json',
  }
  if (useSession && settings.sessionId) main.sessionId = settings.sessionId
  return main
}

function mapHttpError(status: number): FnsError {
  if (status === 401 || status === 403) return new FnsError('session', 'Сессия недействительна')
  if (status === 404) return new FnsError('notfound', 'Чек не найден')
  if (status === 429) return new FnsError('limit', 'Слишком много запросов')
  if (status >= 500) return new FnsError('server', 'Ошибка сервиса ФНС')
  return new FnsError('server', `Неожиданный ответ ${status}`)
}

async function send(method: 'GET' | 'POST', path: string, body?: unknown, useSession = false): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${FNS_HOST}${path}`, {
      method,
      headers: headers(useSession),
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new FnsError('network', 'ФНС не ответила за 30 секунд')
    }
    throw new FnsError('network', 'Нет связи с ФНС')
  }

  if (!response.ok) throw mapHttpError(response.status)

  try {
    return await response.json()
  } catch {
    throw new FnsError('server', 'Не удалось разобрать ответ ФНС')
  }
}

/* ------------------------------ Сессия -------------------------------- */

let refreshing: Promise<void> | null = null

function saveSession(data: unknown): void {
  const record = data as { sessionId?: unknown; refresh_token?: unknown }
  if (typeof record.sessionId !== 'string' || !record.sessionId) {
    throw new FnsError('auth', 'ФНС не выдала сессию')
  }
  writeFnsSettings({
    sessionId: record.sessionId,
    refreshToken: typeof record.refresh_token === 'string' ? record.refresh_token : undefined,
    sessionSavedAt: Date.now(),
  })
}

/** Вход по ИНН и паролю ЛК. Пароль нигде не сохраняем. */
export async function fnsLogin(inn: string, password: string): Promise<void> {
  const settings = readFnsSettings()
  if (!inn.trim() || !password.trim()) throw new FnsError('auth', 'Укажите ИНН и пароль')
  if (!settings.clientSecret.trim()) throw new FnsError('config', 'Не указан client_secret')

  writeFnsSettings({ inn: inn.trim() })
  const data = await send('POST', '/v2/mobile/users/lkfl/auth', {
    inn: inn.trim(),
    password,
    client_secret: settings.clientSecret.trim(),
  })
  saveSession(data)
}

/** Продление сессии: один общий промис, чтобы не было гонки refresh'ей */
export async function fnsRefresh(): Promise<void> {
  if (refreshing) return refreshing

  refreshing = (async () => {
    const settings = readFnsSettings()
    if (!settings.refreshToken) throw new FnsError('session', 'Нет refresh-токена')

    const data = await send('POST', '/v2/mobile/users/refresh', {
      client_secret: settings.clientSecret.trim(),
      refresh_token: settings.refreshToken,
    })
    saveSession(data)
  })()

  try {
    await refreshing
  } finally {
    refreshing = null
  }
}

async function withSession<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action()
  } catch (error) {
    if (error instanceof FnsError && error.code === 'session') {
      await fnsRefresh()
      return action()
    }
    throw error
  }
}

/* ------------------------------- Чек ---------------------------------- */

/** Создать тикет: id живёт на стороне ФНС */
async function createTicket(qr: string): Promise<string> {
  const data = await withSession(() =>
    send('POST', '/v2/ticket', { qr }, true) as Promise<{ id?: unknown; status?: unknown }>,
  )
  if (typeof data?.id !== 'string') throw new FnsError('server', 'ФНС не вернула id тикета')
  return data.id
}

/** Забрать чек по тикету */
async function readTicket(ticketId: string): Promise<{ document?: unknown } | null> {
  try {
    const data = await withSession(() =>
      send('GET', `/v2/tickets/${encodeURIComponent(ticketId)}`, undefined, true),
    )
    return data as { document?: unknown }
  } catch (error) {
    if (error instanceof FnsError && error.code === 'notfound') return null
    throw error
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export interface FnsReceipt {
  qr: QrReceipt
  payload: unknown
  /** Чек, приведённый к нашему формату — его понимает экран проверки */
  parsed: ParsedReceipt
}

interface FnsDocument {
  document?: {
    receipt?: {
      dateTime?: string
      totalSum?: number
      user?: string
      userInn?: string
      retailPlaceAddress?: string
      items?: { name?: string; price?: number; quantity?: number; sum?: number; nds?: number }[]
    }
  }
}

/** Ответ ФНС → ParsedReceipt: суммы уже в копейках, поэтому не пересчитываем */
export function documentToParsed(payload: unknown, qr: QrReceipt): ParsedReceipt {
  const data = payload as FnsDocument
  const receipt = data?.document?.receipt
  const items: ParsedItem[] = (receipt?.items ?? [])
    .filter((item) => typeof item?.sum === 'number' || typeof item?.price === 'number')
    .map((item) => {
      const sumCents = Math.round(item.sum ?? 0)
      const qty = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1
      const unitCents = Math.round(item.price ?? (qty ? sumCents / qty : 0))
      return {
        name: (item.name ?? 'Позиция').trim(),
        qty,
        unitCents,
        sumCents,
        confidence: 1,
      }
    })

  const totalCents =
    typeof receipt?.totalSum === 'number' && receipt.totalSum > 0 ? Math.round(receipt.totalSum) : qr.sumCents

  const warnings: string[] = []
  if (items.length === 0) warnings.push('ФНС вернула чек без позиций')
  const itemsTotal = items.reduce((sum, item) => sum + item.sumCents, 0)
  if (items.length > 0 && itemsTotal !== totalCents) {
    warnings.push('Сумма позиций не совпала с итогом чека')
  }

  return {
    totalCents,
    date: typeof receipt?.dateTime === 'string' ? receipt.dateTime.slice(0, 10) : qr.date,
    items,
    rawText: [receipt?.user ?? '', ...items.map((item) => `${item.name} ${item.sumCents / 100}`)]
      .filter(Boolean)
      .join('\n'),
    warnings,
  }
}

export interface FetchOptions {
  /** Что показать пользователю по мере ожидания */
  onStatus?: (message: string) => void
  /** Паузы между попытками: тесты передают [0] */
  delaysMs?: number[]
}

/**
 * Получить чек из ФНС по строке QR.
 * Сначала кэш (повторный скан того же чека не тратит запросы), затем тикет
 * и несколько попыток: свежий чек может появиться не сразу.
 */
export async function fetchReceiptByQr(qrString: string, options: FetchOptions = {}): Promise<FnsReceipt> {
  const qr = parseFnsQr(qrString)
  if (!qr) throw new FnsError('invalid', 'Это не QR кассового чека')

  const cached = await db.fnsCache.get(qr.key).catch(() => undefined)
  if (cached) {
    try {
      const payload = JSON.parse(cached.payload) as unknown
      return { qr, payload, parsed: documentToParsed(payload, qr) }
    } catch {
      await db.fnsCache.delete(qr.key).catch(() => {})
    }
  }

  let lastError: unknown = null

  for (const [index, delay] of (options.delaysMs ?? RETRY_DELAYS_MS).entries()) {
    if (delay > 0) {
      options.onStatus?.(`Чек ещё не дошёл до ФНС… попытка ${index + 1}`)
      await sleep(delay)
    }

    try {
      const ticketId = await createTicket(qr.raw)
      const payload = await readTicket(ticketId)

      if (payload?.document) {
        const parsed = documentToParsed(payload, qr)
        await db.fnsCache
          .put({ key: qr.key, ticketId, payload: JSON.stringify(payload), createdAt: Date.now() })
          .catch(() => {})
        return { qr, payload, parsed }
      }

      lastError = new FnsError('notfound', 'Чек пока недоступен')
    } catch (error) {
      lastError = error
      // Лимиты и сессию нет смысла повторять теми же шагами
      if (error instanceof FnsError && (error.code === 'limit' || error.code === 'auth' || error.code === 'config')) {
        throw error
      }
      if (error instanceof FnsError && error.code === 'limit') throw error
    }
  }

  if (lastError instanceof FnsError && lastError.code === 'session') throw lastError
  throw new FnsError('notfound', 'Чек ещё не дошёл до ФНС')
}
