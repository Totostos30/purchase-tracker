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
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { getOcrKey } from '@/lib/settings'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

type Stage = 'idle' | 'compress' | 'ocr' | 'error'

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
  const [folderPhotos, setFolderPhotos] = useState<FolderPhoto[] | null>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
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
    void photoFolderName().then(setFolderName)
  }, [open])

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
    setError(null)
    setStage('compress')
    setProgress(0.1)
    if (previewUrl) URL.revokeObjectURL(previewUrl)

    let slowTimer: ReturnType<typeof setTimeout> | undefined
    try {
      const prepared = await prepareReceipt(file)
      setPreviewUrl(URL.createObjectURL(prepared.photo))

      // Архив фото: если выбрана папка — складываем туда оригинал, чтобы снимок
      // можно было найти в проводнике/галерее
      void savePhotoToFolder(file).then((saved) => {
        if (saved && openRef.current) toast.show(`Фото сохранено: ${saved}`)
      })

      setStage('ocr')
      setProgress(0.35)
      slowTimer = setTimeout(() => setSlow(true), 12_000)

      const text = await recognizeTextWithOcrSpace(prepared.recognition, getOcrKey())
      setProgress(0.9)

      const parsed = parseReceiptText(text)
      if (!openRef.current) return
      setDraft({ photo: prepared.photo, source: 'ocr', parsed })
    } catch (e) {
      if (!openRef.current) return
      setStage('error')
      setError(describeError(e))
    } finally {
      if (slowTimer) clearTimeout(slowTimer)
      setSlow(false)
    }
  }

  function describeError(e: unknown): string {
    if (e instanceof OcrError) {
      if (e.code === 'limit') {
        return 'Облачный сервис упёрся в лимит. Проверьте ключ в «Ещё → Распознавание чеков» или попробуйте позже.'
      }
      if (e.code === 'key') return 'Ключ распознавания не подошёл. Вставьте свой ключ в «Ещё → Распознавание чеков».'
      if (e.code === 'empty') return 'Сервис не нашёл текст на фото. Сфотографируйте чек ровнее и ближе.'
      return e.message
    }
    if (e instanceof Error && /fetch|network|Failed/i.test(e.message)) {
      return 'Нет связи с сервисом распознавания. Проверьте интернет.'
    }
    return 'Не удалось обработать чек. Попробуйте другое фото или введите сумму вручную.'
  }

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void processFile(file)
  }

  const busy = stage === 'compress' || stage === 'ocr'

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Скан чека"
      footer={
        <div className="pb-1">
          {busy ? (
            <div className="flex min-h-[52px] items-center gap-3 rounded-[var(--r-md)] bg-surface-2 px-4">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                <motion.div
                  className="h-full rounded-full bg-accent"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round(progress * 100)}%` }}
                  transition={reduced ? { duration: 0 } : { duration: 0.25 }}
                />
              </div>
              <span className="tnum text-[13px] text-ink-muted">{Math.round(progress * 100)}%</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={close}
              className="min-h-[52px] w-full rounded-[var(--r-md)] bg-surface-2 text-[15px] text-ink"
            >
              Закрыть
            </button>
          )}
        </div>
      }
    >
      <div className="pb-2">
        {previewUrl && (
          <div className="mb-3 overflow-hidden rounded-[var(--r-sm)] bg-surface-2">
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
              className="mb-3 rounded-[var(--r-sm)] bg-danger/10 px-3 py-2.5 text-[13px] leading-[1.45] text-danger"
            >
              {error}
            </motion.div>
          ) : (
            <motion.p
              key="hint"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mb-3 text-[13px] leading-[1.45] text-ink-muted"
            >
              {stage === 'compress' && 'Готовим фото: обрезаем края и выравниваем…'}
              {stage === 'ocr' &&
                (slow
                  ? 'Сервис отвечает дольше обычного — подождите немного…'
                  : 'Распознаём текст чека, это займёт пару секунд…')}
              {stage === 'idle' &&
                'Сфотографируйте чек целиком при хорошем свете — позиции и цены подставим сами.'}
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

        <div className="grid gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => cameraRef.current?.click()}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            <Icon name="camera" size={20} />
            Открыть камеру
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => galleryRef.current?.click()}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-surface-2 text-[15px] text-ink disabled:opacity-40"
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
              className="min-h-11 text-[13px] text-accent disabled:opacity-40"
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
                      className="block w-full overflow-hidden rounded-[var(--r-sm)] bg-surface-2 active:opacity-80"
                    >
                      <span className="block aspect-square overflow-hidden">
                        <img
                          src={URL.createObjectURL(photo.file)}
                          alt={photo.name}
                          loading="lazy"
                          className="size-full object-cover"
                        />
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
