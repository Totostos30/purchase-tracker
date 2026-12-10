import type { ParsedItem, ParsedReceipt } from '@/features/receipts/parse'
import { parseReceiptText } from '@/features/receipts/parse'
import { AI_BASE_URL, AI_MODEL_HINT } from '@/config/ai'
import { getAiKey, getAiModel, setAiModel } from '@/lib/settings'
import { activeProvider } from '@/lib/providers'
import { db } from '@/db/db'
import { todayISO } from '@/lib/date'

/**
 * Распознавание чека мультимодальной моделью (Nemotron Omni через anymodel.org).
 *
 * Модель возвращает строгий JSON: дату, итог и позиции. Если она ответила текстом
 * вместо JSON — прогоняем текст через наш обычный разбор, чтобы не терять чек.
 */

const PROMPT = `Ты — точный распознаватель кассовых чеков по фотографии.
Верни ТОЛЬКО JSON без пояснений и без markdown:
{"date":"YYYY-MM-DD","total":0.00,"items":[{"name":"...","qty":1,"price":0.00,"sum":0.00}]}

Правила:
- price — цена за единицу ПОСЛЕ всех скидок, sum — итог по позиции (цена × количество для весовых);
- qty — количество (1, 2, 0.950 и т. п.), если не указано — 1;
- строки «скидка», «НДС», «итог», «оплата», «сдача», «бонусы» — НЕ позиции;
- total — итоговая сумма чека (строка «ИТОГ»), а не подытог;
- названия — как в чеке, без кода товара в начале;
- если дата не читается, верни null вместо date;
- числа — положительные, в рублях с копейками.`

export type AiErrorCode = 'key' | 'model' | 'limit' | 'network' | 'empty' | 'timeout'

export class AiError extends Error {
  code: AiErrorCode

  constructor(code: AiErrorCode, message: string) {
    super(message)
    this.name = 'AiError'
    this.code = code
  }
}

const TIMEOUT_MS = 120_000

/** Провайдер из настроек: свой endpoint и ключ */
function providerConfig(): { baseUrl: string; key: string; model: string } | null {
  const provider = activeProvider()
  if (!provider?.apiKey) return null
  return { baseUrl: provider.baseUrl, key: provider.apiKey, model: provider.model.id }
}

function authHeaders(key: string, type: 'openai' | 'anthropic' = 'openai'): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }
  if (type === 'anthropic') headers['anthropic-version'] = '2023-06-01'
  return headers
}

/** SHA-256 содержимого фото: ключ кэша распознавания */
async function hashPhoto(photo: Blob): Promise<string> {
  const buffer = await photo.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000

/** Blob → data URL, чтобы отдать картинку модели */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new AiError('network', 'Не удалось прочитать фото'))
    reader.readAsDataURL(blob)
  })
}

/**
 * Уточняет id модели: спрашиваем список у провайдера и ищем Nemotron.
 * Найденный id запоминаем, чтобы не дёргать /models каждый раз.
 */
export async function resolveModel(key: string): Promise<string> {
  const configured = getAiModel()
  if (configured) return configured

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(`${AI_BASE_URL}/models`, {
      headers: authHeaders(key),
      signal: controller.signal,
    })
    if (response.status === 401 || response.status === 403) {
      throw new AiError('key', 'Ключ не подошёл: сервер ответил ' + response.status)
    }
    if (!response.ok) {
      throw new AiError('network', `Список моделей недоступен (${response.status})`)
    }
    const payload = (await response.json()) as { data?: { id?: string }[] }
    const ids = (payload.data ?? []).map((model) => model.id ?? '').filter(Boolean)
    const nemotron =
      ids.find((id) => /nemotron/i.test(id) && /omni/i.test(id)) ??
      ids.find((id) => /nemotron/i.test(id)) ??
      ids.find((id) => /nvidia/i.test(id))

    if (!nemotron) {
      throw new AiError(
        'model',
        'В anymodel.org не нашлась модель Nemotron. Укажите id модели в настройках.',
      )
    }
    setAiModel(nemotron)
    return nemotron
  } catch (error) {
    if (error instanceof AiError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiError('timeout', 'Список моделей не ответил за 20 секунд')
    }
    throw new AiError('network', 'Нет связи с anymodel.org. Проверьте интернет.')
  } finally {
    clearTimeout(timer)
  }
}

/** Проверка ключа из настроек: возвращает id модели, которая ответит за чеки */
export async function checkAiKey(): Promise<string> {
  const key = getAiKey()
  if (!key) throw new AiError('key', 'Сначала вставьте ключ anymodel.org')
  setAiModel('')
  return resolveModel(key)
}

interface AiReceiptItem {
  name?: unknown
  qty?: unknown
  price?: unknown
  sum?: unknown
}

interface AiReceiptJson {
  date?: unknown
  total?: unknown
  items?: unknown
}

function toCents(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value * 100)
  if (typeof value === 'string') {
    const normalized = value.replace(/[^\d.,-]/g, '').replace(/\s/g, '').replace(',', '.')
    const parsed = Number.parseFloat(normalized)
    if (Number.isFinite(parsed)) return Math.round(parsed * 100)
  }
  return null
}

function toQty(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.replace(',', '.').replace(/[^\d.]/g, ''))
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return 1
}

function asIsoDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const match = value.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return undefined
  const iso = `${match[1]}-${match[2]}-${match[3]}`
  return Number.isNaN(Date.parse(`${iso}T12:00:00`)) ? undefined : iso
}

/** Достаём JSON из ответа модели: иногда она оборачивает его в ```json */
export function extractJson(text: string): AiReceiptJson | null {
  const trimmed = text.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as AiReceiptJson
  } catch {
    return null
  }
}

/** JSON модели → наш ParsedReceipt (итог, дата, позиции) */
export function parseAiAnswer(rawText: string): ParsedReceipt {
  const json = extractJson(rawText)
  const warnings: string[] = []

  if (!json) {
    // Модель ответила текстом — пробуем обычный разбор
    const fallback = parseReceiptText(rawText)
    return { ...fallback, rawText }
  }

  const items: ParsedItem[] = []
  const list = Array.isArray(json.items) ? json.items : []
  for (const raw of list as AiReceiptItem[]) {
    const name = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim() : ''
    const sumCents = toCents(raw.sum) ?? 0
    const priceCents = toCents(raw.price)
    const qty = toQty(raw.qty)
    const finalSum = sumCents > 0 ? sumCents : priceCents ? Math.round(priceCents * qty) : 0
    if (!name || finalSum <= 0) continue
    items.push({
      name,
      qty,
      unitCents: priceCents && priceCents > 0 ? priceCents : Math.round(finalSum / qty),
      sumCents: finalSum,
      confidence: 0.95,
    })
  }

  let totalCents = toCents(json.total) ?? undefined
  const itemsSum = items.reduce((sum, item) => sum + item.sumCents, 0)
  if (!totalCents && itemsSum > 0) totalCents = itemsSum
  if (totalCents && totalCents <= 0) totalCents = undefined

  const date = asIsoDate(json.date) ?? todayISO()
  if (!asIsoDate(json.date)) warnings.push('Дата не найдена — поставлена сегодняшняя.')
  if (items.length === 0) warnings.push('Позиции не распознаны — проверьте сумму и введите вручную.')

  return {
    ...(totalCents ? { totalCents } : {}),
    date,
    items,
    rawText,
    warnings,
  }
}

/**
 * Распознаёт чек по фото. Возвращает готовый ParsedReceipt —
 * экран проверки дальше работает как раньше.
 */
export async function recognizeReceiptWithAi(photo: Blob, signal?: AbortSignal): Promise<ParsedReceipt> {
  const provider = providerConfig()
  const key = provider?.key ?? getAiKey()
  if (!key) {
    throw new AiError(
      'key',
      'Провайдер не подключён. Добавьте его в «Ещё → Распознавание чеков → Другой провайдер».',
    )
  }

  const baseUrl = provider?.baseUrl ?? AI_BASE_URL
  const endpointType = activeProvider()?.type ?? 'openai'
  const model = provider?.model || (await resolveModel(key))

  // Повторный скан того же фото не тратит запрос: сначала смотрим кэш
  let cacheKey = ''
  try {
    cacheKey = await hashPhoto(photo)
    const cached = await db.aiCache.get(cacheKey)
    if (cached && Date.now() - cached.createdAt < CACHE_TTL_MS) {
      try {
        return JSON.parse(cached.payload) as ParsedReceipt
      } catch {
        await db.aiCache.delete(cacheKey)
      }
    }
  } catch {
    // crypto или IndexedDB недоступны — просто идём в сеть
  }

  const dataUrl = await blobToDataUrl(photo)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  // Пользователь может остановить распознавание: гасим и таймаут, и его сигнал
  const stop = signal
    ? typeof AbortSignal.any === 'function'
      ? AbortSignal.any([controller.signal, signal])
      : controller.signal
    : controller.signal
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: authHeaders(key, endpointType),
      signal: stop,
      body: JSON.stringify({
        model,
        temperature: 0,
        stream: false,
        max_tokens: 3000,
        messages: [
          { role: 'system', content: PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Распознай этот чек и верни JSON по правилам.' },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
    })

    if (response.status === 401 || response.status === 403) {
      throw new AiError('key', 'Ключ anymodel.org не подошёл')
    }
    if (response.status === 404) {
      throw new AiError('model', `Модель «${model}» недоступна. Проверьте id в настройках.`)
    }
    if (response.status === 429) {
      throw new AiError('limit', 'Лимит запросов исчерпан. Попробуйте позже.')
    }
    if (!response.ok) {
      throw new AiError('network', `Сервис ответил ${response.status}. Попробуйте ещё раз.`)
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[]
    }
    const content = payload.choices?.[0]?.message?.content
    const text = typeof content === 'string' ? content : JSON.stringify(content ?? '')
    if (!text.trim()) {
      throw new AiError('empty', 'Модель вернула пустой ответ. Сфотографируйте чек ровнее.')
    }

    const parsed = parseAiAnswer(text)
    if (parsed.items.length === 0 && !parsed.totalCents) {
      throw new AiError(
        'empty',
        'На фото не удалось разобрать чек. Сфотографируйте его целиком при хорошем свете.',
      )
    }

    // Кэшируем удачный ответ: повторный скан того же снимка бесплатный
    if (cacheKey) {
      try {
        await db.aiCache.put({ hash: cacheKey, payload: JSON.stringify(parsed), createdAt: Date.now() })
      } catch {
        // кэш не критичен
      }
    }

    return parsed
  } catch (error) {
    if (error instanceof AiError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiError('timeout', 'Модель не ответила за 2 минуты. Попробуйте ещё раз.')
    }
    throw new AiError('network', 'Нет связи с anymodel.org. Проверьте интернет.')
  } finally {
    clearTimeout(timer)
  }
}

export { AI_MODEL_HINT }
