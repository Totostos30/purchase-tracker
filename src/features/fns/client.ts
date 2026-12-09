import { db } from '@/db/db'
import { parseFnsQr, type QrReceipt } from '@/features/receipts/qr'
import type { ParsedItem, ParsedReceipt } from '@/features/receipts/parse'
import { readFnsSettings, writeFnsSettings } from '@/features/fns/config'
import { isNativeApp } from '@/lib/platform'

/**
 * Адаптер неофициального API «Проверки чеков» ФНС.
 *
 * Всё общение с ФНС живёт только здесь: если API изменится или появится
 * официальное, меняется этот файл. Запросы идут из приложения, данные
 * (ИНН, client_secret) вводит сам пользователь в настройках.
 */

export const FNS_HOST = 'https://irkkt-mobile.nalog.ru:8888'

/** Паузы между попытками: свежий чек появляется в базе ФНС не сразу */
const RETRY_DELAYS_MS = [0, 5_000, 15_000, 30_000, 60_000, 90_000]

/** Сессия живёт около суток — обновляем заранее, за 12 часов */
const SESSION_STALE_MS = 12 * 60 * 60 * 1000

/** Допуск сверки позиций с итогом: кассы округляют */
const SUM_TOLERANCE_CENTS = 2

import { fnsLog } from '@/features/fns/log'

/** Диагностика: пишется в журнал настроек и в logcat */
function log(...args: unknown[]): void {
  fnsLog(args.map((value) => (typeof value === 'string' ? value : JSON.stringify(value))).join(' '))
}

export type FnsErrorCode =
  | 'auth'
  | 'session'
  | 'notfound'
  | 'notreceipt'
  | 'network'
  | 'limit'
  | 'invalid'
  | 'request'
  | 'credentials'
  | 'server'
  | 'upgrade'
  | 'config'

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
      case 'credentials':
        return 'ФНС не приняла ИНН или пароль. Проверьте данные личного кабинета и client_secret'
      case 'notfound':
        return 'Чек ещё не дошёл до ФНС. Попробуйте через несколько минут'
      case 'notreceipt':
        return 'Это не кассовый чек — ФНС его не признала'
      case 'limit':
        return 'ФНС ограничила запросы. Попробуйте позже'
      case 'invalid':
        return 'Не удалось прочитать QR-код, отсканируйте заново'
      case 'request':
        return 'ФНС не приняла запрос. Проверьте данные подключения в настройках'
      case 'upgrade':
        return 'ФНС обновила API — вышло обновление приложения'
      case 'config':
        return 'Заполните данные ФНС в настройках: ИНН и client_secret'
      case 'network':
        return 'Сервис ФНС недоступен, попробуйте позже'
      case 'server':
        return 'ФНС ответила неожиданно — откройте журнал ФНС в настройках'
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
    'User-Agent': `billchecker/${settings.clientVersion} (${settings.deviceOs}; Scale/2.75)`,
    'Content-Type': 'application/json',
  }
  if (useSession && settings.sessionId) main.sessionId = settings.sessionId
  return main
}

function mapHttpError(status: number, body = ''): FnsError {
  if (status === 400) return new FnsError('request', 'ФНС отклонила запрос')
  if (status === 401 || status === 403) {
    // На /lkfl/auth 403 означает «пользователь не найден или пароль неверный»
    if (/password|not correct|not found|user was not/i.test(body)) {
      return new FnsError('credentials', 'Неверный ИНН или пароль')
    }
    return new FnsError('session', 'Сессия недействительна')
  }
  if (status === 404) return new FnsError('notfound', 'Чек не найден')
  if (status === 426) return new FnsError('upgrade', 'API ФНС обновилось')
  if (status === 429) return new FnsError('limit', 'Слишком много запросов')
  if (status >= 500) return new FnsError('server', 'Ошибка сервиса ФНС')
  return new FnsError('server', `Неожиданный ответ ${status}`)
}

/**
 * Запрос к ФНС. Тело всегда передаём объектом (CapacitorHttp сам сериализует),
 * а ответ читаем текстом: сервер может вернуть не JSON, а plain text —
 * например `Session was not found` при протухшей сессии.
 */
async function send(method: 'GET' | 'POST', path: string, body?: unknown, useSession = false): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${FNS_HOST}${path}`, {
      method,
      headers: headers(useSession),
      // CapacitorHttp в APK сериализует объект сам; строка может задвоиться в JSON
      ...(body !== undefined ? { body: isNativeApp() ? (body as BodyInit) : JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new FnsError('network', 'ФНС не ответила за 30 секунд')
    }
    throw new FnsError('network', 'Нет связи с ФНС')
  }

  let text = ''
  try {
    text = await response.text()
  } catch {
    throw new FnsError('server', 'Не удалось прочитать ответ ФНС')
  }

  if (!response.ok) {
    // Тело ошибки ФНС объясняет причину — пишем в журнал и в текст ошибки
    log(`${method} ${path} → HTTP ${response.status}: ${text.slice(0, 160)}`)
    throw mapHttpError(response.status, text)
  }

  if (!text.trim()) throw new FnsError('server', 'ФНС вернула пустой ответ')

  try {
    const parsed = JSON.parse(text) as unknown
    log(`${method} ${path} → HTTP ${response.status} ok`)
    return parsed
  } catch {
    log(`${method} ${path} → не JSON:`, text.slice(0, 120))
    // Не JSON: по опыту это либо протухшая сессия, либо жалоба на заголовки
    if (/session/i.test(text)) throw new FnsError('session', 'Сессия не найдена')
    if (/header is missing/i.test(text)) throw new FnsError('request', 'ФНС не увидела обязательный заголовок')
    if (/fiscalData/i.test(text)) throw new FnsError('request', 'ФНС не разобрала тело запроса')
    throw new FnsError('server', text.slice(0, 200))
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
    ...(typeof record.refresh_token === 'string' ? { refreshToken: record.refresh_token } : {}),
    ...(typeof (record as { refreshToken?: unknown }).refreshToken === 'string'
      ? { refreshToken: (record as { refreshToken: string }).refreshToken }
      : {}),
    sessionSavedAt: Date.now(),
  })
}

/** Вход по ИНН и паролю ЛК. Пароль не сохраняем и не трогаем (trim только у ИНН). */
export async function fnsLogin(inn: string, password: string): Promise<void> {
  const settings = readFnsSettings()
  if (!inn.trim()) throw new FnsError('auth', 'Укажите ИНН')
  if (!password) throw new FnsError('auth', 'Укажите пароль')
  if (!settings.clientSecret.trim()) throw new FnsError('config', 'Не указан client_secret')

  writeFnsSettings({ inn: inn.trim() })
  log('вход в ФНС…')
  let data: unknown
  try {
    data = await send('POST', '/v2/mobile/users/lkfl/auth', {
      inn: inn.trim(),
      password,
      client_secret: settings.clientSecret.trim(),
    })
  } catch (error) {
    // На входе любой отказ 401/403 — это неверные данные, а не протухшая сессия
    if (error instanceof FnsError && (error.code === 'session' || error.code === 'auth')) {
      throw new FnsError('credentials', 'Неверный ИНН или пароль')
    }
    throw error
  }
  saveSession(data)
  log('сессия получена')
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
    log('сессия обновлена')
  })()

  try {
    await refreshing
  } finally {
    refreshing = null
  }
}

/** Проактивно обновляем сессию до 12 часов: не ждём 401 */
async function ensureFreshSession(): Promise<void> {
  const settings = readFnsSettings()
  if (!settings.sessionId || !settings.refreshToken) return
  const savedAt = settings.sessionSavedAt ?? 0
  if (Date.now() - savedAt < SESSION_STALE_MS) return
  await fnsRefresh().catch(() => {})
}

async function withSession<T>(action: () => Promise<T>): Promise<T> {
  await ensureFreshSession()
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

interface TicketCreated {
  id: string
  status: number
}

/** Статусы тикета: 0/1/3 — ещё грузится, 2 — готов, 8/9/15 — не будет */
async function createTicket(qr: string): Promise<TicketCreated> {
  const data = (await withSession(() => send('POST', '/v2/ticket', { qr }, true))) as {
    id?: unknown
    status?: unknown
  }

  if (typeof data?.id !== 'string') throw new FnsError('server', 'ФНС не вернула id тикета')
  const status = typeof data.status === 'number' ? data.status : 0
  log(`тикет ${data.id}, статус ${status}`)
  return { id: data.id, status }
}

function assertTicketStatus(status: number): void {
  // 8 — автономная касса/чек не найден, 9 — ошибка получения
  if (status === 8 || status === 9) throw new FnsError('notfound', 'Чек недоступен в ФНС')
  // 15 — не кассовый чек
  if (status === 15) throw new FnsError('notreceipt', 'Не кассовый чек')
}

/** Забрать чек по тикету */
async function readTicket(ticketId: string): Promise<{ document?: unknown; ticket?: unknown } | null> {
  try {
    const data = await withSession(() =>
      send('GET', `/v2/tickets/${encodeURIComponent(ticketId)}`, undefined, true),
    )
    const status = (data as { status?: unknown }).status
    log(`GET тикета ${ticketId} → статус ${typeof status === 'number' ? status : '—'}`)
    return data as { document?: unknown; ticket?: unknown }
  } catch (error) {
    if (error instanceof FnsError && error.code === 'notfound') return null
    throw error
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export interface FnsReceipt {
  qr: QrReceipt
  payload: unknown
  parsed: ParsedReceipt
  operationType: number
}

interface FnsPayload {
  document?: { receipt?: FnsReceiptData }
  ticket?: { document?: { receipt?: FnsReceiptData } }
  operation?: { date?: string; type?: number }
  seller?: { name?: string }
}

interface FnsReceiptData {
  dateTime?: string | number
  totalSum?: number
  user?: string
  userInn?: string
  retailPlaceAddress?: string
  operationType?: number
  items?: { name?: string; price?: number; quantity?: number; sum?: number }[]
}

/** Дата: operation.date с таймзоной → локальный день; иначе dateTime (строка или число) */
export function receiptDate(payload: FnsPayload, qr: QrReceipt): string {
  const fromOperation = payload.operation?.date
  if (typeof fromOperation === 'string') {
    const parsed = new Date(fromOperation)
    if (!Number.isNaN(parsed.getTime())) {
      const pad = (value: number) => String(value).padStart(2, '0')
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`
    }
  }

  const receipt = payload.ticket?.document?.receipt ?? payload.document?.receipt
  const dateTime = receipt?.dateTime

  if (typeof dateTime === 'string' && dateTime) {
    if (/^\d{4}-\d{2}-\d{2}/.test(dateTime)) return dateTime.slice(0, 10)
    const parsed = new Date(dateTime)
    if (!Number.isNaN(parsed.getTime())) {
      const pad = (value: number) => String(value).padStart(2, '0')
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`
    }
  }

  if (typeof dateTime === 'number' && Number.isFinite(dateTime)) {
    const milliseconds = dateTime < 1e12 ? dateTime * 1000 : dateTime
    const parsed = new Date(milliseconds)
    if (!Number.isNaN(parsed.getTime())) {
      const pad = (value: number) => String(value).padStart(2, '0')
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`
    }
  }

  return qr.date
}

/** Ответ ФНС → ParsedReceipt: суммы уже в копейках, поэтому не пересчитываем */
export function documentToParsed(payload: unknown, qr: QrReceipt): ParsedReceipt {
  const data = payload as FnsPayload
  const receipt = data.ticket?.document?.receipt ?? data.document?.receipt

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

  const operationType = data.operation?.type ?? receipt?.operationType ?? qr.operation

  const warnings: string[] = []
  if (items.length === 0) warnings.push('ФНС вернула чек без позиций')

  const itemsTotal = items.reduce((sum, item) => sum + item.sumCents, 0)
  if (items.length > 0 && Math.abs(itemsTotal - totalCents) > SUM_TOLERANCE_CENTS) {
    warnings.push(
      Math.abs(itemsTotal - totalCents) > 100
        ? 'Сумма позиций сильно расходится с итогом — проверьте'
        : 'Сумма позиций немного не совпала с итогом (округление)',
    )
  }

  // Возврат: 2 — возврат прихода, 4 — возврат расхода. Суммы в чеке положительные.
  if (operationType === 2 || operationType === 4) {
    warnings.push('Это возврат: проверьте, что сумма не должна уменьшить расходы')
  }

  return {
    totalCents,
    date: receiptDate(data, qr),
    operationType,
    fiscal: { fn: qr.fn, fd: qr.fd, fp: qr.fp },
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
 * Сначала кэш (чек иммутабелен, срок не ограничен), затем тикет и попытки:
 * свежий чек может появиться в выдаче не сразу.
 */
export async function fetchReceiptByQr(qrString: string, options: FetchOptions = {}): Promise<FnsReceipt> {
  const qr = parseFnsQr(qrString)
  if (!qr) throw new FnsError('invalid', 'Это не QR кассового чека')

  let ticketId: string | null = null

  const cached = await db.fnsCache.get(qr.key).catch(() => undefined)
  if (cached) {
    if (!cached.payload) {
      // Остался только тикет от прошлой попытки — продолжаем опрашивать его
      ticketId = cached.ticketId ?? null
    } else {
      try {
        const payload = JSON.parse(cached.payload) as unknown
        const parsed = documentToParsed(payload, qr)
        return { qr, payload, parsed, operationType: parsed.operationType ?? 1 }
      } catch {
        await db.fnsCache.delete(qr.key).catch(() => {})
      }
    }
  }

  const delays = options.delaysMs ?? RETRY_DELAYS_MS
  let lastError: unknown = null

  for (const [index, delay] of delays.entries()) {
    if (delay > 0) {
      options.onStatus?.(`Чек ещё не дошёл до ФНС… попытка ${index + 1}`)
      await sleep(delay)
    }

    try {
      if (!ticketId) {
        const ticket = await createTicket(qr.raw)
        assertTicketStatus(ticket.status)
        ticketId = ticket.id
        // Запоминаем тикет: если приложение закроют, продолжим с него
        await db.fnsCache
          .put({ key: qr.key, ticketId, payload: '', createdAt: Date.now() })
          .catch(() => {})
      }

      const payload = await readTicket(ticketId)
      const receipt = (payload as FnsPayload | null)?.ticket ?? null
      const data = payload as FnsPayload | null

      const hasReceipt = Boolean(
        data?.ticket?.document?.receipt ?? data?.document?.receipt,
      )

      if (hasReceipt) {
        log('чек получен', qr.key)
        const parsed = documentToParsed(payload, qr)
        await db.fnsCache
          .put({ key: qr.key, ticketId: ticketId ?? undefined, payload: JSON.stringify(payload), createdAt: Date.now() })
          .catch(() => {})
        return { qr, payload, parsed, operationType: parsed.operationType ?? 1 }
      }

      log(`чек ещё не готов (тикет ${ticketId})`)

      void receipt
      lastError = new FnsError('notfound', 'Чек пока недоступен')
    } catch (error) {
      lastError = error
      if (error instanceof FnsError) {
        // Эти ситуации не станут лучше от ожидания
        if (['limit', 'auth', 'config', 'upgrade', 'notreceipt', 'request', 'invalid'].includes(error.code)) {
          throw error
        }
      }
    }
  }

  if (lastError instanceof FnsError && ['session', 'notreceipt', 'upgrade'].includes(lastError.code)) {
    throw lastError
  }
  log('чек не появился за отведённое время')
  throw new FnsError('notfound', 'Чек ещё не дошёл до ФНС')
}
