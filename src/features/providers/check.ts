import type { Provider } from '@/lib/providers'

/** Проверка ключа и список моделей: спрашиваем API с заголовком Authorization: Bearer */

export class ProviderError extends Error {}

function headers(provider: Pick<Provider, 'apiKey' | 'type'>): Record<string, string> {
  const base: Record<string, string> = {
    'Content-Type': 'application/json',
    // Пользуемся всегда этой схемой, как договорились
    Authorization: `Bearer ${provider.apiKey}`,
  }
  if (provider.type === 'anthropic') base['anthropic-version'] = '2023-06-01'
  return base
}

function url(provider: Pick<Provider, 'baseUrl'>, path: string): string {
  return `${provider.baseUrl.replace(/\/+$/, '')}${path}`
}

/** Список моделей OpenAI-совместимого endpoint */
export async function fetchModels(provider: Provider): Promise<string[]> {
  if (!provider.apiKey) throw new ProviderError('Ключ не задан')
  if (!provider.baseUrl.startsWith('http')) throw new ProviderError('Базовый URL должен начинаться с http')

  let response: Response
  try {
    response = await fetch(url(provider, '/models'), {
      headers: headers(provider),
      signal: AbortSignal.timeout(20_000),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ProviderError('Сервер не ответил за 20 секунд')
    }
    throw new ProviderError('Не удалось связаться с сервером')
  }

  if (response.status === 401 || response.status === 403) {
    throw new ProviderError('Ключ не подходит: сервер ответил ' + response.status)
  }
  if (response.status === 404) {
    throw new ProviderError('Endpoint /models не найден — проверьте базовый URL')
  }
  if (!response.ok) throw new ProviderError('Сервер ответил ' + response.status)

  const data = (await response.json()) as { data?: { id?: string }[] }
  return (data.data ?? []).map((item) => String(item.id ?? '')).filter(Boolean).sort()
}

/** Минимальный запрос к Anthropic-совместимому endpoint */
async function anthropicPing(provider: Provider): Promise<void> {
  if (!provider.model.id) {
    throw new ProviderError('Укажите ID модели — без неё Anthropic не проверить')
  }

  let response: Response
  try {
    response = await fetch(url(provider, '/messages'), {
      method: 'POST',
      headers: headers(provider),
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        model: provider.model.id,
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ping' }],
      }),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ProviderError('Сервер не ответил за 25 секунд')
    }
    throw new ProviderError('Не удалось связаться с сервером')
  }

  if (response.status === 401 || response.status === 403) {
    throw new ProviderError('Ключ не подходит: сервер ответил ' + response.status)
  }
  if (response.status === 404) throw new ProviderError('Endpoint /messages не найден — проверьте базовый URL')
  if (!response.ok) throw new ProviderError('Сервер ответил ' + response.status)
}

export interface CheckResult {
  /** Модель, которую стоит поставить в форму (если пользователь не указал) */
  modelId: string | null
  models: string[]
}

export async function checkProviderKey(provider: Provider): Promise<CheckResult> {
  try {
    if (provider.type === 'anthropic') {
      await anthropicPing(provider)
      return { modelId: provider.model.id || null, models: provider.model.id ? [provider.model.id] : [] }
    }

    const models = await fetchModels(provider)
    const wanted = provider.model.id.trim()
    const chosen =
      (wanted && models.includes(wanted) ? wanted : null) ??
      models.find((id) => /nemotron/i.test(id) && /omni/i.test(id)) ??
      models.find((id) => /nemotron/i.test(id)) ??
      models.find((id) => /chat|instruct|gpt|claude|gemini|vision/i.test(id)) ??
      models[0] ??
      null
    return { modelId: wanted || chosen, models }
  } catch (error) {
    if (error instanceof ProviderError) throw error
    throw new ProviderError(error instanceof Error ? error.message : 'Не удалось проверить ключ')
  }
}
