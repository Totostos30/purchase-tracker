/** Провайдеры распознавания: пользователь добавляет свой endpoint и ключ. */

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

const LIST_KEY = 'pt.providers'
const ACTIVE_KEY = 'pt.activeProvider'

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

function readList(): Provider[] {
  try {
    const raw = localStorage.getItem(LIST_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is Provider => Boolean(item) && typeof (item as Provider).id === 'string')
  } catch {
    return []
  }
}

function writeList(list: Provider[]): void {
  localStorage.setItem(LIST_KEY, JSON.stringify(list))
}

export function listProviders(): Provider[] {
  return readList()
}

export function providerById(id: string): Provider | null {
  return readList().find((provider) => provider.id === id) ?? null
}

/** Активный провайдер: сохранённый выбор или первый добавленный */
export function activeProvider(): Provider | null {
  const id = localStorage.getItem(ACTIVE_KEY)
  if (id) {
    const found = providerById(id)
    if (found) return found
  }
  return readList()[0] ?? null
}

export function setActiveProvider(id: string | null): void {
  if (id) localStorage.setItem(ACTIVE_KEY, id)
  else localStorage.removeItem(ACTIVE_KEY)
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

/** Проверяем поля и нормализуем адрес */
export function validateDraft(draft: ProviderDraft, existingId?: string): string | null {
  if (!draft.id.trim()) return 'Укажите ID провайдера'
  const id = draft.id.trim()
  if (!/^[\w.-]+$/.test(id)) return 'ID: только буквы, цифры, точка, дефис и подчёркивание'

  const duplicate = readList().find((provider) => provider.id === id)
  if (duplicate && duplicate.id !== existingId) return `ID «${id}» уже занят`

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

/** Сохранить (добавить или обновить) и сделать активным */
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

  const list = readList()
  const index = list.findIndex((item) => item.id === provider.id)
  if (index >= 0) list[index] = provider
  else list.push(provider)

  writeList(list)
  setActiveProvider(provider.id)
  return provider
}

export function removeProvider(id: string): void {
  writeList(readList().filter((provider) => provider.id !== id))
  if (localStorage.getItem(ACTIVE_KEY) === id) setActiveProvider(null)
}
