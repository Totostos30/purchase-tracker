import { afterEach, describe, expect, it, vi } from 'vitest'
import { OcrError, recognizeTextWithOcrSpace } from './ocr'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.useRealTimers()
})

const respond = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }))

describe('облачный OCR: поведение при сбоях', () => {
  it('успех: отдаёт текст', async () => {
    globalThis.fetch = respond(200, { ParsedResults: [{ ParsedText: 'ИТОГ 100.00' }] })
    const text = await recognizeTextWithOcrSpace(new Blob(['x']), 'key')
    expect(text).toContain('ИТОГ')
  })

  it('429 → понятная ошибка про лимит', async () => {
    globalThis.fetch = respond(429, {})
    await expect(recognizeTextWithOcrSpace(new Blob(['x']), 'key')).rejects.toMatchObject({
      code: 'limit',
    })
  })

  it('403 → ошибка про ключ', async () => {
    globalThis.fetch = respond(403, {})
    await expect(recognizeTextWithOcrSpace(new Blob(['x']), 'key')).rejects.toMatchObject({ code: 'key' })
  })

  it('ошибка разбора на стороне сервиса', async () => {
    globalThis.fetch = respond(200, { IsErroredOnProcessing: true, ErrorMessage: 'no text' })
    await expect(recognizeTextWithOcrSpace(new Blob(['x']), 'key')).rejects.toMatchObject({ code: 'empty' })
  })

  it('файл больше 1 МБ не отправляем', async () => {
    const big = new Blob([new Uint8Array(1_100_000)])
    await expect(recognizeTextWithOcrSpace(big, 'key')).rejects.toBeInstanceOf(OcrError)
  })

  it('зависший запрос обрывается по таймауту, а не висит вечно', async () => {
    vi.useFakeTimers()
    globalThis.fetch = vi.fn((_url, init) => {
      const signal = (init as RequestInit | undefined)?.signal as AbortSignal | undefined
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      })
    }) as unknown as typeof fetch

    const pending = recognizeTextWithOcrSpace(new Blob(['x']), 'key')
    const assertion = expect(pending).rejects.toMatchObject({ code: 'network' })
    await vi.advanceTimersByTimeAsync(26_000)
    await assertion
  })
})
