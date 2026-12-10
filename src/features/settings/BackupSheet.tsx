import { useEffect, useState } from 'react'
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

/**
 * Папка бэкапов: список файлов, которые сохранило приложение.
 * В APK — «Документы/Сдача»; в вебе — папка, выбранная один раз.
 */
export function BackupSheet({ open, onClose, onRestore, onExport, onPickDevice }: BackupSheetProps) {
  const native = isNativeApp()
  const [entries, setEntries] = useState<BackupEntry[]>([])
  const [folder, setFolder] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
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

  async function reload() {
    setFolder(await backupFolderName())
    setEntries(native ? await listNativeBackups() : await listWebBackups())
  }

  async function restore(entry: BackupEntry) {
    try {
      const file = native ? await readNativeBackup(entry.name) : await readWebBackup(entry.name)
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

  return (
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
          <ul className="mt-4 overflow-hidden rounded-md bg-surface">
            {entries.map((entry, index) => (
              <li
                key={entry.name}
                className={`flex items-center gap-2 px-3 py-2 ${index < entries.length - 1 ? 'border-b border-line/60' : ''}`}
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
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  )
}
