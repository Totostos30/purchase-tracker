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

/** Флаг «модель уже скачана» — чтобы настройки не показывали «не скачано» после перехода по вкладкам */
const MODEL_FLAG = 'pt.ocrModelReady'

/** Есть ли модель на устройстве: смотрим кэш service worker, затем флаг */
export async function isOcrModelReady(): Promise<boolean> {
  const flag = localStorage.getItem(MODEL_FLAG) === '1'
  try {
    if ('caches' in window) {
      const url = new URL('tesseract/lang/rus.traineddata', document.baseURI).href
      for (const key of await caches.keys()) {
        const cache = await caches.open(key)
        const hit = await cache.match(url)
        if (hit) return true
      }
    }
  } catch {
    // кэш недоступен (приватный режим) — верим флагу
  }
  return flag
}

function markModelReady(ready: boolean): void {
  if (ready) localStorage.setItem(MODEL_FLAG, '1')
  else localStorage.removeItem(MODEL_FLAG)
}

/** Ограничитель по времени: воркер не должен «висеть» на скачивании модели */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms)
    }),
  ])
}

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
  try {
    await withTimeout(
      getWorker(),
      180_000,
      'Модель не скачалась за 3 минуты. Проверьте интернет и попробуйте ещё раз.',
    )
    markModelReady(true)
    scheduleIdleShutdown()
  } catch (error) {
    markModelReady(false)
    throw error
  }
}

/** Распознать текст чека локально. Прогресс 0..1 */
export async function recognizeWithTesseract(
  image: Blob,
  onProgress?: (value: number) => void,
): Promise<string> {
  if (!tesseractSupported()) throw new Error('Локальное распознавание недоступно')
  lastProgress = onProgress

  let worker: TesseractWorker
  try {
    worker = await withTimeout(
      getWorker(),
      180_000,
      'Модель не скачалась. Откройте «Ещё → Распознавание чеков → Скачать модель» и попробуйте снова.',
    )
    markModelReady(true)
  } catch (error) {
    markModelReady(false)
    throw error
  }

  onProgress?.(0)
  const { data } = await withTimeout(
    worker.recognize(image),
    120_000,
    'Распознавание заняло больше двух минут. Попробуйте другое фото.',
  )
  onProgress?.(1)
  scheduleIdleShutdown()
  const text = data.text?.trim() ?? ''
  if (!text) throw new Error('На фото не удалось найти текст')
  return text
}
