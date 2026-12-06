/** Облачный OCR с открытым CORS: бесплатный тариф 25 000 запросов/мес (500/день), 1 МБ на файл */

const ENDPOINT = 'https://api.ocr.space/parse/image'

/** Демо-ключ OCR.space: работает с жёсткими лимитами, годится только чтобы попробовать */
export const DEMO_OCR_KEY = 'helloworld'

export class OcrError extends Error {
  readonly code: 'network' | 'key' | 'limit' | 'empty' | 'unknown'
  constructor(code: OcrError['code'], message: string) {
    super(message)
    this.code = code
  }
}

interface OcrSpaceResponse {
  ParsedResults?: { ParsedText?: string }[]
  IsErroredOnProcessing?: boolean
  ErrorMessage?: string | string[]
  ErrorDetails?: string
}

export async function recognizeTextWithOcrSpace(blob: Blob, apiKey: string): Promise<string> {
  if (blob.size > 1_000_000) {
    throw new OcrError('unknown', 'Фото больше 1 МБ — уменьшите его или снимите ближе.')
  }

  const form = new FormData()
  form.append('apikey', apiKey)
  form.append('language', 'rus')
  form.append('OCREngine', '2')
  form.append('isOverlayRequired', 'false')
  form.append('scale', 'true')
  form.append('file', blob, 'receipt.jpg')

  let response: Response
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  try {
    response = await fetch(ENDPOINT, { method: 'POST', body: form, signal: controller.signal })
  } catch (error) {
    // Без таймаута «Распознаём текст…» могло висеть бесконечно на плохой сети
    const aborted = error instanceof DOMException && error.name === 'AbortError'
    throw new OcrError(
      'network',
      aborted
        ? 'Сервис не ответил за 25 секунд. Попробуйте ещё раз или переключитесь на «На телефоне».'
        : 'Нет связи с сервисом распознавания. Проверьте интернет.',
    )
  } finally {
    clearTimeout(timer)
  }

  if (response.status === 403) {
    throw new OcrError('key', 'Ключ OCR не принят. Проверьте его в настройках.')
  }
  if (response.status === 429) {
    throw new OcrError('limit', 'Лимит бесплатных распознаваний исчерпан. Попробуйте позже или укажите свой ключ.')
  }
  if (!response.ok) {
    throw new OcrError('unknown', `Сервис ответил ошибкой ${response.status}.`)
  }

  const data = (await response.json()) as OcrSpaceResponse
  if (data.IsErroredOnProcessing) {
    const msg = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join(' ') : data.ErrorMessage
    throw new OcrError('empty', msg || 'Текст на фото не распознан.')
  }

  const text = data.ParsedResults?.map((r) => r.ParsedText ?? '').join('\n') ?? ''
  if (!text.trim()) throw new OcrError('empty', 'Текст на фото не распознан.')
  return text
}
