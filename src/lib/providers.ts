/** Провайдер распознавания: один, свой endpoint и ключ. */

export type EndpointType = 'openai' | 'anthropic'

export interface ProviderModel {
  /** Пустой — подберём автоматически при проверке ключа */
  id: string
  contextTokens: number
  maxInputTokens: number
  maxOutputTokens: number
}

export interface Provider {
  id: string
  type: EndpointType
  baseUrl: string
  apiKey: string
  model: ProviderModel
  createdAt: number
}

/**
 * Провайдер без секрета — то, что можно показать в бэкапе и в списке настроек.
 * Ключ живёт только на устройстве: в JSON-бэкап он не попадает.
 */
export interface PublicProvider extends Omit<Provider, 'apiKey'> {
  /** был ли ключ на момент экспорта — на импорте его всё равно вводят заново */
  hasKey?: boolean
}

const KEY = 'pt.provider'

/** Рекомендуемые значения — можно заменить при добавлении */
export const RECOMMENDED = {
  contextTokens: 128_000,
  maxInputTokens: 32_000,
  maxOutputTokens: 4_000,
} as const

export const ENDPOINT_TYPES: { value: EndpointType; label: string; hint: string }[] = [
  { value: 'openai', label: 'OpenAI', hint: 'POST /chat/completions, заголовок Authorization: Bearer' },
  { value: 'anthropic', label: 'Anthropic', hint: 'POST /messages, заголовок Authorization: Bearer' },
]

/** Единственный подключённый провайдер или null */
export function activeProvider(): Provider | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Provider
    if (!parsed || typeof parsed.id !== 'string' || !parsed.baseUrl) return null
    return parsed
  } catch {
    return null
  }
}

export function hasProvider(): boolean {
  return Boolean(activeProvider()?.apiKey)
}

/** Секрет наружу не отдаём: в бэкап, в журнал и в тосты идёт только «sk-…abcd» */
export function publicProvider(provider: Provider): PublicProvider {
  const { apiKey: _apiKey, ...rest } = provider
  return { ...rest, hasKey: Boolean(provider.apiKey) }
}

/** Маска ключа для подписи в настройках: sk-…abcd */
export function maskKey(apiKey: string): string {
  const key = apiKey.trim()
  if (!key) return ''
  if (key.length <= 8) return '•'.repeat(Math.min(8, Math.max(4, key.length)))
  return `${key.slice(0, 3)}…${key.slice(-4)}`
}

export function clearProvider(): void {
  localStorage.removeItem(KEY)
}

export interface ProviderDraft {
  id: string
  type: EndpointType
  baseUrl: string
  apiKey: string
  model: ProviderModel
}

export function emptyDraft(): ProviderDraft {
  return {
    id: '',
    type: 'openai',
    baseUrl: 'https://',
    apiKey: '',
    model: { id: '', ...RECOMMENDED },
  }
}

export function draftFrom(provider: Provider | null): ProviderDraft {
  if (!provider) return emptyDraft()
  return {
    id: provider.id,
    type: provider.type,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: { ...provider.model },
  }
}

/** Проверяем поля и нормализуем адрес */
export function validateDraft(draft: ProviderDraft): string | null {
  if (!draft.id.trim()) return 'Укажите ID провайдера'
  if (!/^[\w.-]+$/.test(draft.id.trim())) return 'ID: только буквы, цифры, точка, дефис и подчёркивание'

  let url: URL
  try {
    url = new URL(draft.baseUrl.trim())
  } catch {
    return 'Базовый URL должен быть полным адресом, например https://api.example.com/v1'
  }
  if (!/^https?:$/.test(url.protocol)) return 'Адрес должен начинаться с http:// или https://'
  if (!draft.apiKey.trim()) return 'Укажите ключ API'

  for (const [label, value] of [
    ['контекст', draft.model.contextTokens],
    ['входные токены', draft.model.maxInputTokens],
    ['выходные токены', draft.model.maxOutputTokens],
  ] as const) {
    if (!Number.isFinite(value) || value <= 0) return `Модель: ${label} — нужно положительное число`
  }

  return null
}

/** Сохранить провайдера (он же становится активным, потому что он один) */
export function saveProvider(draft: ProviderDraft): Provider {
  const provider: Provider = {
    id: draft.id.trim(),
    type: draft.type,
    baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
    apiKey: draft.apiKey.trim(),
    model: {
      id: draft.model.id.trim(),
      contextTokens: Math.round(draft.model.contextTokens),
      maxInputTokens: Math.round(draft.model.maxInputTokens),
      maxOutputTokens: Math.round(draft.model.maxOutputTokens),
    },
    createdAt: Date.now(),
  }

  localStorage.setItem(KEY, JSON.stringify(provider))
  return provider
}
