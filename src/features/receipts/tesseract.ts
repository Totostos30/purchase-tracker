/**
 * Офлайн-распознавание чеков через Tesseract.js (LSTM, русская модель).
 *
 * Зачем: если сети нет или облачный OCR упёрся в лимит — сумму и позиции
 * всё равно можно достать, ничего не отправляя наружу.
 *
 * Ассеты лежат в public/tesseract и подтягиваются скриптом scripts/fetch-ocr-assets.mjs.
 * Воркер создаётся один раз и живёт до двух минут простоя: на телефоне это
 * заметно экономит память и время повторного распознавания.
 */

type TesseractWorker = {
  recognize: (image: Blob | string) => Promise<{ data: { text: string } }>
  terminate: () => Promise<unknown>
}

let workerPromise: Promise<TesseractWorker> | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
let lastProgress: ((value: number) => void) | undefined

/** Есть ли вообще смысл пробовать: был бы WebAssembly */
export function tesseractSupported(): boolean {
  return typeof WebAssembly === 'object' && typeof Worker === 'function'
}

async function getWorker(): Promise<TesseractWorker> {
  if (workerPromise) return workerPromise

  workerPromise = (async () => {
    const base = new URL('tesseract/', document.baseURI).href
    const { createWorker } = await import('tesseract.js')
    const worker = (await createWorker('rus', 1, {
      workerPath: `${base}worker.min.js`,
      // Указываем конкретный файл ядра: иначе tesseract выберет relaxedsimd-сборку,
      // а мы поставляем только SIMD, чтобы не тянуть лишние 6 МБ
      corePath: `${base}tesseract-core-simd-lstm.wasm.js`,
      langPath: `${base}lang`,
      gzip: false,
      logger: (message: { status?: string; progress?: number }) => {
        if (typeof message?.progress === 'number' && Number.isFinite(message.progress)) {
          lastProgress?.(Math.max(0, Math.min(1, message.progress)))
        }
      },
    })) as unknown as TesseractWorker
    return worker
  })().catch((error) => {
    workerPromise = null
    throw error
  })

  return workerPromise
}

function scheduleIdleShutdown(): void {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    const pending = workerPromise
    workerPromise = null
    void pending?.then((worker) => worker.terminate()).catch(() => {})
  }, 120_000)
}

/** Прогрев: скачивает модель и поднимает воркер (для офлайн-режима) */
export async function warmUpTesseract(onProgress?: (value: number) => void): Promise<void> {
  if (!tesseractSupported()) throw new Error('Этот браузер не умеет распознавать локально')
  lastProgress = onProgress
  await getWorker()
  scheduleIdleShutdown()
}

/** Распознать текст чека локально. Прогресс 0..1 */
export async function recognizeWithTesseract(
  image: Blob,
  onProgress?: (value: number) => void,
): Promise<string> {
  if (!tesseractSupported()) throw new Error('Локальное распознавание недоступно')
  lastProgress = onProgress
  const worker = await getWorker()
  onProgress?.(0)
  const { data } = await worker.recognize(image)
  onProgress?.(1)
  scheduleIdleShutdown()
  const text = data.text?.trim() ?? ''
  if (!text) throw new Error('На фото не удалось найти текст')
  return text
}
