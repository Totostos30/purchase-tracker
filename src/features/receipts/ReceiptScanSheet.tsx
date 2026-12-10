import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AiError, recognizeReceiptWithAi } from '@/features/receipts/vision'
import {
  listPhotoFolder,
  photoFolderName,
  savePhotoToFolder,
  type FolderPhoto,
} from '@/features/receipts/photoFolder'
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { makePreviewUrl, releasePreview } from '@/features/receipts/preview'
import { navigate } from '@/lib/router'
import { activeProvider } from '@/lib/providers'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

type Stage = 'idle' | 'read' | 'ai' | 'error'

/** Фото из папки + уменьшенное превью для сетки */
type FolderThumb = FolderPhoto & { thumbUrl?: string }

/**
 * Скан чека: фото → подготовка (кроп, выравнивание) → облачное распознавание →
 * экран проверки. Позиции чека разбираются уже на экране проверки.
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
  const [slow, setSlow] = useState(false)
  const [folderName, setFolderName] = useState<string | null>(null)
  const [folderPhotos, setFolderPhotos] = useState<FolderThumb[] | null>(null)
  /** Есть ли подключённый провайдер с ключом */
  const [hasKey, setHasKey] = useState(() => Boolean(activeProvider()?.apiKey))
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  /** Текущий запрос распознавания: кнопка «Остановить» гасит его */
  const abortRef = useRef<AbortController | null>(null)
  /** Blob-URL уменьшенных превью, чтобы освободить память при закрытии */
  const thumbsRef = useRef<string[]>([])
  const openRef = useRef(open)
  openRef.current = open

  function resetThumbs(): void {
    for (const url of thumbsRef.current) releasePreview(url)
    thumbsRef.current = []
  }

  // Каждое открытие — с чистого листа: не тащим старую ошибку и старое фото
  useEffect(() => {
    if (!open) return
    setStage('idle')
    setError(null)
    setFolderPhotos(null)
    resetThumbs()
    setPreviewUrl((prev) => {
      releasePreview(prev)
      return null
    })
    setHasKey(Boolean(activeProvider()?.apiKey))
    void photoFolderName().then(setFolderName)
    return () => {
      // Шит закрыли во время распознавания — останавливаем запрос, чтобы не тратить лимиты
      abortRef.current?.abort()
      abortRef.current = null
    }
  }, [open])

  useEffect(() => {
    return () => {
      resetThumbs()
      setPreviewUrl((prev) => {
        releasePreview(prev)
        return null
      })
    }
  }, [])

  async function openFolder() {
    resetThumbs()
    const photos = await listPhotoFolder()
    if (photos.length === 0) {
      toast.show('В папке нет фотографий')
      return
    }

    // Сначала показываем сетку с заглушками, превью досоздаём по мере готовности:
    // уменьшенные копии декодируются быстро и не грузят память оригиналами
    setFolderPhotos(photos)
    const shown = photos.slice(0, 12)
    const ready: FolderThumb[] = []
    for (const photo of shown) {
      if (!openRef.current) break
      const thumbUrl = await makePreviewUrl(photo.file, { maxSize: 320, quality: 0.7 })
      thumbsRef.current.push(thumbUrl)
      ready.push({ ...photo, thumbUrl })
      if (openRef.current) setFolderPhotos([...ready, ...photos.slice(ready.length)])
    }
  }

  async function processFile(file: File) {
    setError(null)
    setStage('read')
    setProgress(0.1)
    releasePreview(previewUrl)

    const controller = new AbortController()
    abortRef.current?.abort()
    abortRef.current = controller

    let slowTimer: ReturnType<typeof setTimeout> | undefined
    try {
      // Показываем уменьшенную копию: оригинал нужен только модели и архиву.
      // Превью готовится параллельно, распознавание не ждёт.
      void makePreviewUrl(file, { maxSize: 1080, quality: 0.82 }).then((url) => {
        if (!openRef.current) {
          releasePreview(url)
          return
        }
        setPreviewUrl((prev) => {
          releasePreview(prev)
          return url
        })
      })

      // Архив фото: если выбрана папка — складываем туда оригинал, чтобы снимок
      // можно было найти в проводнике/галерее
      void savePhotoToFolder(file).then((saved) => {
        if (saved && openRef.current) toast.show(`Фото сохранено: ${saved}`)
      })

      setStage('ai')
      setProgress(0.35)
      slowTimer = setTimeout(() => setSlow(true), 25_000)

      setProgress(0.5)
      const parsed = await recognizeReceiptWithAi(file, controller.signal)
      setProgress(0.9)

      if (!openRef.current || controller.signal.aborted) return
      setDraft({ photo: file, source: 'ocr', parsed })
    } catch (e) {
      if (!openRef.current) return
      if (controller.signal.aborted) {
        // Это не ошибка: пользователь сам остановил распознавание
        setStage('idle')
        setProgress(0)
        return
      }
      setStage('error')
      setError(describeError(e))
    } finally {
      if (slowTimer) clearTimeout(slowTimer)
      if (abortRef.current === controller) abortRef.current = null
      setSlow(false)
    }
  }

  /** Остановить распознавание: запрос прерывается, счётчик запросов не тратится зря */
  function stopRecognition() {
    abortRef.current?.abort()
    abortRef.current = null
    setStage('idle')
    setProgress(0)
    setSlow(false)
    toast.show('Распознавание остановлено')
  }

  function describeError(e: unknown): string {
    if (e instanceof AiError) {
      if (e.code === 'key') return 'Провайдер не подключён: «Ещё → Распознавание чеков → Другой провайдер».'
      if (e.code === 'model') return e.message
      if (e.code === 'limit') return 'Лимит запросов исчерпан. Попробуйте позже.'
      if (e.code === 'empty') return e.message
      return e.message
    }
    if (e instanceof Error && /fetch|network|Failed/i.test(e.message)) {
      return 'Нет связи с сервисом распознавания. Проверьте интернет.'
    }
    return 'Не удалось распознать чек. Попробуйте другое фото или введите сумму вручную.'
  }

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void processFile(file)
  }

  const busy = stage === 'read' || stage === 'ai'

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Скан чека"
      footer={
        <div className="pb-1">
          {busy ? (
            <div className="flex min-h-[52px] items-center gap-3 rounded-md bg-surface-2 px-4">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                <motion.div
                  className="h-full rounded-full bg-accent"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round(progress * 100)}%` }}
                  transition={reduced ? { duration: 0 } : { duration: 0.25 }}
                />
              </div>
              <span className="tnum text-caption text-ink-muted">{Math.round(progress * 100)}%</span>
              <button
                type="button"
                onClick={stopRecognition}
                className="min-h-11 shrink-0 rounded-full px-2 text-small text-danger active:bg-surface"
              >
                Остановить
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={close}
              className="min-h-[52px] w-full rounded-md bg-surface-2 text-body text-ink"
            >
              Закрыть
            </button>
          )}
        </div>
      }
    >
      <div className="pb-2">
        {previewUrl && (
          <div className="mb-3 overflow-hidden rounded-sm bg-surface-2">
            <img src={previewUrl} alt="Фото чека" className="max-h-[42vh] w-full object-contain" />
          </div>
        )}

        <AnimatePresence mode="wait">
          {error ? (
            <motion.div
              key="error"
              role="status"
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              className="mb-3 rounded-sm bg-danger/10 px-3 py-2.5 text-caption leading-[1.45] text-danger"
            >
              {error}
            </motion.div>
          ) : (
            <motion.p
              key="hint"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mb-3 text-caption leading-[1.45] text-ink-muted"
            >
              {stage === 'read' && 'Читаем фотографию…'}
              {stage === 'ai' &&
                (slow
                  ? 'Модель думает дольше обычного — это нормально для больших чеков…'
                  : 'Распознаём чек через ИИ, обычно 10–30 секунд…')}
              {stage === 'idle' &&
                'Сфотографируйте чек целиком при хорошем свете — позиции и цены подставим сами. Фото уйдёт выбранному провайдеру только на время распознавания.'}
            </motion.p>
          )}
        </AnimatePresence>

        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={onPick}
          className="sr-only"
          aria-hidden
          tabIndex={-1}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          onChange={onPick}
          className="sr-only"
          aria-hidden
          tabIndex={-1}
        />

        {!hasKey && (
          <div className="mb-3 rounded-md border border-line bg-surface px-3.5 py-3">
            <p className="text-caption leading-[1.45] text-ink-muted">
              Провайдер не подключён. Добавьте его в «Ещё → Распознавание чеков → Другой провайдер»:
              ID, endpoint, ключ и модель.
            </p>
            <button
              type="button"
              onClick={() => {
                close()
                navigate('/settings')
              }}
              className="mt-2 min-h-11 w-full rounded-sm bg-surface-2 text-body text-ink"
            >
              Открыть настройки
            </button>
          </div>
        )}

        <div className="grid gap-2">
          <button
            type="button"
            disabled={busy || !hasKey}
            onClick={() => cameraRef.current?.click()}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-md bg-accent text-body font-medium text-accent-ink disabled:opacity-40"
          >
            <Icon name="camera" size={20} />
            Открыть камеру
          </button>

          <button
            type="button"
            disabled={busy || !hasKey}
            onClick={() => galleryRef.current?.click()}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-md bg-surface-2 text-body text-ink disabled:opacity-40"
          >
            Выбрать фото из галереи
          </button>

        </div>

        {folderName && (
          <div className="mt-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => (folderPhotos ? setFolderPhotos(null) : void openFolder())}
              className="min-h-11 text-caption text-accent disabled:opacity-40"
            >
              {folderPhotos ? 'Скрыть папку' : `Из папки «${folderName}»`}
            </button>

            {folderPhotos && (
              <ul className="mt-2 grid grid-cols-3 gap-2">
                {folderPhotos.slice(0, 12).map((photo) => (
                  <li key={photo.name}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void processFile(photo.file)}
                      className="block w-full overflow-hidden rounded-sm bg-surface-2 active:opacity-80"
                    >
                      <span className="block aspect-square overflow-hidden bg-surface-2">
                        {photo.thumbUrl && (
                          <img
                            src={photo.thumbUrl}
                            alt={photo.name}
                            loading="lazy"
                            decoding="async"
                            className="size-full object-cover"
                          />
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}
