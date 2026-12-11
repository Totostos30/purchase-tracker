import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '@/ui/Sheet'
import { Icon } from '@/ui/Icon'
import { isNativeApp } from '@/lib/platform'
import { toast } from '@/ui/toastStore'
import {
  backupFolderName,
  chooseBackupFolder,
  humanFileSize,
  listNativeBackups,
  listWebBackups,
  readNativeBackup,
  readWebBackup,
  removeWebFolder,
  shareNativeBackup,
  shareWebBackup,
  supportsBackupFolderPicker,
  type BackupEntry,
} from '@/lib/backupFiles'

interface BackupSheetProps {
  open: boolean
  onClose: () => void
  /** выбранный файл уходит в обычный импорт с превью */
  onRestore: (file: File) => void
  /** «Сделать бэкап» — тот же экспорт, что и кнопка в настройках */
  onExport: () => void
  /** Выбор файла в системном хранилище (Android SAF / файловый диалог) */
  onPickDevice: () => void
}

/** В шите показываем только последние копии — остальное в полноэкранном списке */
const MAX_VISIBLE_BACKUPS = 3

/**
 * Папка бэкапов: список файлов, которые сохранило приложение.
 * В APK — «Документы/Сдача»; в вебе — папка, выбранная один раз.
 *
 * В шите — три последних бэкапа и кнопка «Показать все», которая открывает
 * полноэкранный список с кнопкой выхода сверху.
 */
export function BackupSheet({ open, onClose, onRestore, onExport, onPickDevice }: BackupSheetProps) {
  const native = isNativeApp()
  const [entries, setEntries] = useState<BackupEntry[]>([])
  const [folder, setFolder] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [full, setFull] = useState(false)
  const showAllRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    setFull(false)
    let cancelled = false
    void (async () => {
      setLoading(true)
      const [name, list] = await Promise.all([
        backupFolderName(),
        native ? listNativeBackups() : listWebBackups(),
      ])
      if (cancelled) return
      setFolder(name)
      setEntries(list)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [open, native])

  // Полноэкранный список: Esc закрывает его, а не шит под ним
  useEffect(() => {
    if (!full) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setFull(false)
      showAllRef.current?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [full])

  async function reload() {
    setFolder(await backupFolderName())
    setEntries(native ? await listNativeBackups() : await listWebBackups())
  }

  async function restore(entry: BackupEntry) {
    try {
      const file = native ? await readNativeBackup(entry.name) : await readWebBackup(entry.name)
      setFull(false)
      onClose()
      onRestore(file)
    } catch {
      toast.show('Не удалось открыть файл бэкапа')
    }
  }

  async function share(entry: BackupEntry) {
    const ok = native ? await shareNativeBackup(entry.name) : await shareWebBackup(entry.name)
    if (!ok) toast.show('Не удалось поделиться файлом')
  }

  function entryRow(entry: BackupEntry, index: number, total: number) {
    return (
      <li
        key={entry.name}
        className={`flex items-center gap-2 px-3 py-2 ${index < total - 1 ? 'border-b border-line/60' : ''}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-small text-ink">{entry.label}</span>
          <span className="block text-caption text-ink-muted">
            {humanFileSize(entry.size) || entry.name}
          </span>
        </span>
        <button
          type="button"
          onClick={() => void share(entry)}
          aria-label={`Сохранить бэкап ${entry.label} в другое место`}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted active:bg-surface-2"
        >
          <Icon name="download" size={17} />
        </button>
        <button
          type="button"
          onClick={() => void restore(entry)}
          className="min-h-11 shrink-0 rounded-full bg-surface-2 px-3 text-caption text-ink active:bg-line"
        >
          Восстановить
        </button>
      </li>
    )
  }

  const visible = entries.slice(0, MAX_VISIBLE_BACKUPS)

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Бэкапы" size="full">
        <div className="pb-4">
          <p className="text-caption leading-[1.45] text-ink-muted">
            {native
              ? `Папка: ${folder ?? 'Документы/Сдача'}`
              : folder
                ? `Папка: «${folder}»`
                : 'Папка не выбрана — экспорт скачивает файл в «Загрузки»'}
          </p>
          <p className="mt-1 text-caption leading-[1.4] text-ink-faint">
            Файл, выбранный с устройства, копируется сюда — список и хранилище остаются
            синхронными.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onClose()
                onExport()
              }}
              className="min-h-11 rounded-full bg-accent px-4 text-small font-medium text-accent-ink"
            >
              Сделать бэкап
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onPickDevice()
              }}
              className="min-h-11 rounded-full bg-surface-2 px-4 text-small text-ink"
            >
              Файл с устройства
            </button>
            {!native && supportsBackupFolderPicker() && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await chooseBackupFolder()
                    await reload()
                  } catch {
                    /* пользователь закрыл выбор папки */
                  }
                }}
                className="min-h-11 rounded-full bg-surface-2 px-4 text-small text-ink"
              >
                {folder ? 'Сменить папку' : 'Выбрать папку'}
              </button>
            )}
            {!native && folder && (
              <button
                type="button"
                onClick={async () => {
                  await removeWebFolder()
                  await reload()
                }}
                className="min-h-11 rounded-full px-3 text-caption text-ink-muted"
              >
                Забыть папку
              </button>
            )}
          </div>

          {!native && !supportsBackupFolderPicker() && (
            <p className="mt-2 text-caption leading-[1.4] text-ink-faint">
              Этот браузер не умеет давать приложению папку. Бэкапы скачиваются в «Загрузки», список
              ниже недоступен.
            </p>
          )}

          {loading ? (
            <p className="mt-4 text-caption text-ink-muted">Смотрим папку…</p>
          ) : entries.length === 0 ? (
            <p className="mt-4 rounded-md bg-surface-2 px-3.5 py-3 text-caption leading-[1.45] text-ink-muted">
              Пока ни одного бэкапа. «Сделать бэкап» сохранит файл сюда, и он появится в этом списке.
            </p>
          ) : (
            <>
              <ul className="mt-4 overflow-hidden rounded-md bg-surface">
                {visible.map((entry, index) => entryRow(entry, index, visible.length))}
              </ul>
              {entries.length > MAX_VISIBLE_BACKUPS && (
                <button
                  ref={showAllRef}
                  type="button"
                  onClick={() => setFull(true)}
                  className="mt-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-full bg-surface-2 text-small text-ink active:bg-line"
                >
                  Показать все ({entries.length})
                  <Icon name="chevron-right" size={16} className="text-ink-faint" />
                </button>
              )}
            </>
          )}
        </div>
      </Sheet>

      {full &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Все бэкапы"
            className="fixed inset-0 flex flex-col bg-base text-ink"
            style={{ zIndex: 'calc(var(--z-sheet) + 1)' }}
          >
            <header
              className="flex shrink-0 items-center gap-2 border-b border-line px-3 pb-3"
              style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}
            >
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setFull(false)
                  showAllRef.current?.focus({ preventScroll: true })
                }}
                aria-label="Выйти из списка бэкапов"
                className="grid size-11 place-items-center rounded-full text-ink-muted active:bg-surface-2"
              >
                <Icon name="arrow-left" size={20} strokeWidth={1.9} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-title font-semibold">Все бэкапы</p>
                <p className="truncate text-caption text-ink-muted">
                  {entries.length} {entries.length === 1 ? 'файл' : 'файлов'} ·{' '}
                  {native ? (folder ?? 'Документы/Сдача') : (folder ?? 'папка не выбрана')}
                </p>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2">
              <ul className="overflow-hidden rounded-md bg-surface">
                {entries.map((entry, index) => entryRow(entry, index, entries.length))}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
