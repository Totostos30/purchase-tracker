import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { prepareReceipt } from '@/features/receipts/images'
import { OcrError, recognizeTextWithOcrSpace } from '@/features/receipts/ocr'
import { parseReceiptText } from '@/features/receipts/parse'
import { recognizeWithTesseract, tesseractSupported } from '@/features/receipts/tesseract'
import { decodeQrFromImage, parseFiscalQr } from '@/features/receipts/qr'
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { todayISO } from '@/lib/date'
import { getOcrKey } from '@/lib/settings'
import { Sheet } from '@/ui/Sheet'

type Stage = 'idle' | 'compress' | 'qr' | 'ocr' | 'local' | 'done' | 'error'

/**
 * Скан чека: фото → QR (офлайн, точно) → облачный OCR (если QR нет) →
 * экран проверки. Всё, что можно, делаем локально.
 */
export function ReceiptScanSheet() {
  const reduced = useReducedMotion()
  const open = useReceiptStore((s) => s.scanOpen)
  const close = useReceiptStore((s) => s.closeScan)
  const setDraft = useReceiptStore((s) => s.setDraft)

  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [cloudError, setCloudError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const lastFile = useRef<File | null>(null)
  const openRef = useRef(open)
  openRef.current = open

  // Каждое открытие — с чистого листа: не тащим старую ошибку и старое фото
  useEffect(() => {
    if (!open) return
    setStage('idle')
    setError(null)
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }, [open])

  // Ушли со страницы — освобождаем blob-URL
  useEffect(() => {
    return () => {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
    }
  }, [])

  async function processFile(file: File) {
    lastFile.current = file
    setError(null)
    setStage('compress')
    if (previewUrl) URL.revokeObjectURL(previewUrl)

    try {
      const prepared = await prepareReceipt(file)
      setPreviewUrl(URL.createObjectURL(prepared.photo))

      setStage('qr')
      const rawQr = await decodeQrFromImage(prepared.recognition)
      const fiscal = rawQr ? parseFiscalQr(rawQr) : null

      if (fiscal) {
        // шит могли закрыть, пока шло распознавание — не открываем поверх
        if (!openRef.current) return
        setDraft({
          photo: prepared.photo,
          source: 'qr',
          fiscal: fiscal.fiscal,
          parsed: {
            ...(fiscal.date ? { date: fiscal.date } : {}),
            ...(fiscal.totalCents ? { totalCents: fiscal.totalCents } : {}),
            items: [],
            rawText: rawQr ?? '',
            warnings: ['Сумма и дата взяты из QR-кода чека — они точные.'],
          },
        })
        setStage('done')
        return
      }

      // 2. Текст: облако (быстро и точно) → Tesseract (локально, без сети)
      let text = ''
      let engine: 'cloud' | 'local' = 'cloud'

      const online = navigator.onLine !== false
      if (online) {
        setStage('ocr')
        try {
          text = await recognizeTextWithOcrSpace(prepared.recognition, getOcrKey())
        } catch (cloudError) {
          // лимит, сеть или отказ сервиса — пробуем локально
          if (!tesseractSupported()) throw cloudError
          setCloudError(cloudError instanceof Error ? cloudError.message : null)
          text = ''
        }
      }

      if (!text) {
        setStage('local')
        setProgress(0)
        text = await recognizeWithTesseract(prepared.recognition, setProgress)
        engine = 'local'
      }

      if (!openRef.current) return
      setDraft({
        photo: prepared.photo,
        source: 'ocr',
        engine,
        parsed: parseReceiptText(text),
      })
      setStage('done')
    } catch (e) {
      setStage('error')
      const message =
        e instanceof OcrError
          ? e.message
          : e instanceof Error && /fetch|network|Failed/i.test(e.message)
            ? 'Нет сети, а локальная модель не готова. Скачайте её в настройках или введите сумму вручную.'
            : 'Не удалось обработать чек. Попробуйте другое фото или введите сумму вручную.'
      setError(message)
    }
  }

  function manual() {
    setDraft({
      photo: new Blob(),
      source: 'manual',
      parsed: { date: todayISO(), items: [], rawText: '', warnings: [] },
    })
    setStage('idle')
  }

  return (
    <Sheet open={open} onClose={close} title="Скан чека">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void processFile(file)
          e.target.value = ''
        }}
      />

      <div className="pb-3">
        {previewUrl ? (
          <div className="overflow-hidden rounded-[var(--r-md)] bg-surface-2">
            <img src={previewUrl} alt="Фото чека" className="max-h-[32dvh] w-full object-contain" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-[var(--r-md)] bg-surface-2 px-4 py-7 active:opacity-80"
          >
            <span className="grid size-14 place-items-center rounded-full bg-surface text-[24px]" aria-hidden>
              📷
            </span>
            <span className="text-[16px] font-medium">Сфотографировать чек</span>
            <span className="max-w-[30ch] text-center text-[13px] text-ink-muted">
              Сначала ищем QR-код: сумма и дата заполнятся точно и без интернета
            </span>
          </button>
        )}

        <AnimatePresence mode="wait">
          {stage !== 'idle' && stage !== 'done' && (
            <motion.div
              key={stage}
              className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3.5 py-3"
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="status"
              aria-live="polite"
            >
              <p className="text-[14px]">
                {stage === 'compress' && 'Готовим фото…'}
                {stage === 'qr' && 'Ищем QR-код на чеке…'}
                {stage === 'ocr' && 'Распознаём текст, это займёт пару секунд…'}
                {stage === 'local' &&
                  `Распознаём на телефоне${progress > 0 ? ` · ${Math.round(progress * 100)}%` : '…'}`}
                {stage === 'error' && (error ?? 'Что-то пошло не так.')}
              </p>
              {stage === 'local' && cloudError && (
                <p className="mt-1 text-[13px] leading-[1.4] text-ink-muted">
                  Облако недоступно — работаем без сети. Первый раз понадобится модель ~10 МБ.
                </p>
              )}
              {(stage === 'qr' || stage === 'ocr' || stage === 'local') && (
                <motion.div
                  className="mt-2 h-1 origin-left rounded-full bg-accent/30"
                  initial={{ scaleX: 0.1 }}
                  animate={{ scaleX: stage === 'local' ? Math.max(0.05, progress) : 0.9 }}
                  transition={{ duration: stage === 'local' ? 0.3 : 5, ease: 'easeOut' }}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-12 rounded-[var(--r-md)] bg-accent px-4 text-[16px] font-medium text-accent-ink active:opacity-85"
          >
            {previewUrl ? 'Другое фото' : 'Выбрать фото'}
          </button>

          {stage === 'error' && lastFile.current && (
            <button
              type="button"
              onClick={() => {
                const file = lastFile.current
                if (file) void processFile(file)
              }}
              className="min-h-11 rounded-[var(--r-md)] bg-surface-2 px-4 text-[14px]"
            >
              Попробовать снова
            </button>
          )}

          <button
            type="button"
            onClick={manual}
            className="min-h-11 rounded-[var(--r-md)] px-4 text-[14px] text-ink-muted"
          >
            Ввести сумму вручную
          </button>
        </div>

        <p className="mt-3 text-[13px] leading-[1.45] text-ink-faint">
          Фото остаётся на телефоне. В облако уходит только снимок — и только если QR не нашёлся.
        </p>
      </div>
    </Sheet>
  )
}
