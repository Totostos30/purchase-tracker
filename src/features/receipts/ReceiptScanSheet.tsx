import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { prepareReceipt } from '@/features/receipts/images'
import { AiError, recognizeReceiptWithAi } from '@/features/receipts/vision'
import {
  listPhotoFolder,
  photoFolderName,
  savePhotoToFolder,
  type FolderPhoto,
} from '@/features/receipts/photoFolder'
import { useReceiptStore } from '@/features/receipts/receiptStore'
import { getAiKey, setAiKey } from '@/lib/settings'
import { Icon } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

type Stage = 'idle' | 'compress' | 'ai' | 'error'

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
  /** Ключ anymodel.org: если его ещё нет — вводим прямо здесь */
  const [hasKey, setHasKey] = useState(() => Boolean(getAiKey()))
  const [keyInput, setKeyInput] = useState('')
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
    setHasKey(Boolean(getAiKey()))
    setKeyInput('')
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

      setStage('ai')
      setProgress(0.35)
      slowTimer = setTimeout(() => setSlow(true), 25_000)

      setProgress(0.5)
      const parsed = await recognizeReceiptWithAi(prepared.recognition)
      setProgress(0.9)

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
    if (e instanceof AiError) {
      if (e.code === 'key') return 'Нужен ключ anymodel.org — вставьте его в «Ещё → Распознавание чеков».'
      if (e.code === 'model') return e.message
      if (e.code === 'limit') return 'Лимит запросов исчерпан. Попробуйте позже.'
      if (e.code === 'empty') return e.message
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

  const busy = stage === 'compress' || stage === 'ai'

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
              {stage === 'ai' &&
                (slow
                  ? 'Модель думает дольше обычного — это нормально для больших чеков…'
                  : 'Распознаём чек через ИИ, обычно 10–30 секунд…')}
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

        {!hasKey && (
          <div className="mb-3 rounded-[var(--r-md)] border border-line bg-surface px-3.5 py-3">
            <p className="text-[13px] leading-[1.45] text-ink-muted">
              Для распознавания нужен ключ anymodel.org — он хранится только на этом устройстве.
            </p>
            <label className="mt-2 block">
              <span className="text-[13px] text-ink-muted">Ключ</span>
              <input
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                placeholder="sk-..."
                spellCheck={false}
                autoComplete="off"
                className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none focus:border-accent"
              />
            </label>
            <button
              type="button"
              disabled={!keyInput.trim()}
              onClick={() => {
                setAiKey(keyInput)
                const ok = Boolean(getAiKey())
                setHasKey(ok)
                setKeyInput('')
                if (ok) toast.show('Ключ сохранён — можно сканировать')
              }}
              className="mt-2 min-h-11 w-full rounded-[var(--r-sm)] bg-accent text-[15px] font-medium text-accent-ink disabled:opacity-40"
            >
              Сохранить ключ
            </button>
          </div>
        )}

        <div className="grid gap-2">
          <button
            type="button"
            disabled={busy || !hasKey}
            onClick={() => cameraRef.current?.click()}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent text-[16px] font-medium text-accent-ink disabled:opacity-40"
          >
            <Icon name="camera" size={20} />
            Открыть камеру
          </button>

          <button
            type="button"
            disabled={busy || !hasKey}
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
