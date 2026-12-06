import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { prepareReceipt } from '@/features/receipts/images'
import { OcrError, recognizeTextWithOcrSpace } from '@/features/receipts/ocr'
import { parseReceiptText } from '@/features/receipts/parse'
import {
  listPhotoFolder,
  photoFolderName,
  savePhotoToFolder,
  type FolderPhoto,
} from '@/features/receipts/photoFolder'
import { isOcrModelReady, recognizeWithTesseract, tesseractSupported } from '@/features/receipts/tesseract'
import { decodeQrFromImage, parseFiscalQr } from '@/features/receipts/qr'
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { todayISO } from '@/lib/date'
import {
  getOcrEngine,
  getOcrKey,
  OCR_ENGINE_LABELS,
  setOcrEngine,
  type OcrEngineMode,
} from '@/lib/settings'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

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
  const [slow, setSlow] = useState(false)
  const [engineMode, setEngineMode] = useState<OcrEngineMode>(() => getOcrEngine())
  const [folderName, setFolderName] = useState<string | null>(null)
  const [folderPhotos, setFolderPhotos] = useState<FolderPhoto[] | null>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const lastFile = useRef<File | null>(null)
  const openRef = useRef(open)
  openRef.current = open

  // Каждое открытие — с чистого листа: не тащим старую ошибку и старое фото
  useEffect(() => {
    if (!open) return
    setStage('idle')
    setError(null)
    setFolderPhotos(null)
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    // папка для архива фото (если пользователь её выбрал)
    void photoFolderName().then(setFolderName)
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

  async function openFolder() {
    const photos = await listPhotoFolder()
    if (photos.length === 0) {
      toast.show('В папке нет фотографий')
      return
    }
    setFolderPhotos(photos)
  }

  async function processFile(file: File) {
    lastFile.current = file
    setError(null)
    setStage('compress')
    if (previewUrl) URL.revokeObjectURL(previewUrl)

    try {
      const prepared = await prepareReceipt(file)
      const previewObjectUrl = URL.createObjectURL(prepared.photo)
      setPreviewUrl(previewObjectUrl)

      // Архив фото: если в настройках выбрана папка — складываем туда оригинал
      // (не сжатый), чтобы снимок можно было найти в проводнике/галерее
      void savePhotoToFolder(file).then((saved) => {
        if (saved && openRef.current) toast.show(`Фото сохранено: ${saved}`)
      })

      setStage('qr')
      // QR ищем по ИСХОДНОМУ файлу: пересжатие только вредит плотности модулей.
      // Если не нашлось — пробуем уже подготовленную (обрезанную) копию.
      let rawQr = await decodeQrFromImage(file)
      if (!rawQr) rawQr = await decodeQrFromImage(prepared.recognition)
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

      // 2. Текст: смотрим, что выбрал пользователь — авто / только облако / только локально
      let text = ''
      let engine: 'cloud' | 'local' = 'cloud'
      const mode = engineMode

      const runCloud = async () => {
        setStage('ocr')
        setCloudError(null)
        // если сервис думает дольше 12 секунд — говорим об этом, чтобы не выглядело зависанием
        const slowTimer = setTimeout(() => setSlow(true), 12_000)
        try {
          return await recognizeTextWithOcrSpace(prepared.recognition, getOcrKey())
        } finally {
          clearTimeout(slowTimer)
          setSlow(false)
        }
      }

      const runLocal = async () => {
        if (!tesseractSupported()) {
          throw new Error('Этот браузер не умеет распознавать локально')
        }
        setStage('local')
        setProgress(0)
        engine = 'local'
        return recognizeWithTesseract(prepared.recognition, setProgress)
      }

      if (mode === 'cloud') {
        // только облако: без «тихого» отката на локальную модель
        text = await runCloud()
      } else if (mode === 'local') {
        text = await runLocal()
      } else {
        // авто: облако → при неудаче локально
        const online = navigator.onLine !== false
        if (online) {
          try {
            text = await runCloud()
          } catch (cloudError) {
            if (!tesseractSupported()) throw cloudError
            // если модель не скачана — не держим человека три минуты в ожидании загрузки
            const modelReady = await isOcrModelReady()
            if (!modelReady) {
              throw new OcrError(
                'unknown',
                'Облако не сработало, а локальная модель не скачана. Откройте «Ещё → Распознавание чеков → Скачать модель» или переключитесь на «На телефоне».',
              )
            }
            setCloudError(cloudError instanceof Error ? cloudError.message : null)
            text = ''
          }
        }
        if (!text) text = await runLocal()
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
      {/* Два разных входа: камера (capture) и выбор из галереи (без capture) */}
      <input
        ref={cameraRef}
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
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void processFile(file)
          e.target.value = ''
        }}
      />

      <div className="pb-3">
        {/* Чем распознавать текст на чеке */}
        <div className="mb-3">
          <p className="text-[13px] text-ink-muted">Чем распознавать текст</p>
          <div className="mt-1.5 flex gap-1.5" role="group" aria-label="Движок распознавания">
            {(['auto', 'cloud', 'local'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={engineMode === mode}
                onClick={() => {
                  setEngineMode(mode)
                  setOcrEngine(mode)
                }}
                className={`relative min-h-11 flex-1 rounded-full border px-2 text-[13px] transition-colors ${
                  engineMode === mode
                    ? 'border-transparent bg-accent font-medium text-accent-ink'
                    : 'border-line text-ink-muted'
                }`}
              >
                {OCR_ENGINE_LABELS[mode]}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[13px] leading-[1.4] text-ink-faint">
            {engineMode === 'auto' && 'Облако, а если не выйдет — на телефоне.'}
            {engineMode === 'cloud' && 'Только облако: быстро и точно, но нужен интернет.'}
            {engineMode === 'local' &&
              'Только на телефоне: фото не уходит, первый раз скачает модель ~10 МБ.'}
          </p>
        </div>
        {previewUrl ? (
          <div className="overflow-hidden rounded-[var(--r-md)] bg-surface-2">
            <img src={previewUrl} alt="Фото чека" className="max-h-[32dvh] w-full object-contain" />
          </div>
        ) : (
          <div className="rounded-[var(--r-md)] bg-surface-2 px-4 py-6">
            <div className="flex flex-col items-center gap-2 text-center">
              <span className="grid size-14 place-items-center rounded-full bg-surface text-[24px]" aria-hidden>
                📷
              </span>
              <span className="text-[16px] font-medium">Сфотографировать чек</span>
              <span className="max-w-[30ch] text-[13px] text-ink-muted">
                Сначала ищем QR-код: сумма и дата заполнятся точно и без интернета
              </span>
            </div>
            <div className="mt-4 grid gap-2">
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="min-h-12 rounded-[var(--r-sm)] bg-accent px-4 text-[15px] font-medium text-accent-ink active:opacity-85"
              >
                Открыть камеру
              </button>
              <button
                type="button"
                onClick={() => galleryRef.current?.click()}
                className="min-h-11 rounded-[var(--r-sm)] bg-surface px-4 text-[15px] text-ink active:opacity-80"
              >
                Выбрать из галереи
              </button>
              {folderName && (
                <button
                  type="button"
                  onClick={openFolder}
                  className="min-h-11 rounded-[var(--r-sm)] bg-surface px-4 text-[15px] text-ink active:opacity-80"
                >
                  Из папки «{folderName}»
                </button>
              )}
            </div>
          </div>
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
                {stage === 'ocr' &&
                  (slow
                    ? 'Сервис отвечает дольше обычного — подождите или переключитесь на «На телефоне»…'
                    : 'Распознаём текст, это займёт пару секунд…')}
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

        {folderPhotos && (
          <div className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3.5 py-3">
            <p className="text-[13px] text-ink-muted">Фото из папки «{folderName}»</p>
            <ul className="mt-2 max-h-[26dvh] space-y-1 overflow-y-auto">
              {folderPhotos.map((photo) => (
                <li key={photo.name}>
                  <button
                    type="button"
                    onClick={() => {
                      setFolderPhotos(null)
                      void processFile(photo.file)
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-[var(--r-sm)] bg-surface px-3 text-left text-[13px] active:opacity-80"
                  >
                    <span aria-hidden>🖼</span>
                    <span className="truncate">{photo.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 flex flex-col gap-2">
          {previewUrl ? (
            <>
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="min-h-12 rounded-[var(--r-md)] bg-accent px-4 text-[16px] font-medium text-accent-ink active:opacity-85"
              >
                Переснять
              </button>
              <button
                type="button"
                onClick={() => galleryRef.current?.click()}
                className="min-h-11 rounded-[var(--r-md)] bg-surface-2 px-4 text-[15px]"
              >
                Выбрать другое из галереи
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="min-h-12 rounded-[var(--r-md)] bg-accent px-4 text-[16px] font-medium text-accent-ink active:opacity-85"
            >
              Открыть камеру
            </button>
          )}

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
