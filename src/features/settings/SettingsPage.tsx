import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import {
  choosePhotoFolder,
  forgetPhotoFolder,
  NATIVE_FOLDER_LABEL,
  photoFolderName,
  supportsFolderPicker,
  supportsNativeArchive,
} from '@/features/receipts/photoFolder'
import { buildBackup, downloadBackup, restoreBackup } from '@/lib/backup'
import { navigate } from '@/lib/router'
import { getThemeMode, setThemeMode, type ThemeMode } from '@/lib/theme'
import { Icon } from '@/ui/Icon'
import { ProviderSheet } from '@/features/providers/ProviderSheet'
import { activeProvider, clearProvider } from '@/lib/providers'
import { toast } from '@/ui/toastStore'

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Системная' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
]


export function SettingsPage() {
  const reduced = useReducedMotion()
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode())
  const [busy, setBusy] = useState(false)
  const [photoFolder, setPhotoFolder] = useState<string | null>(null)
  const [providerSheetOpen, setProviderSheetOpen] = useState(false)
  const [active, setActive] = useState(() => activeProvider())

  useEffect(() => {
    void photoFolderName().then(setPhotoFolder)
  }, [])

  const count = useLiveQuery(() => db.entries.count(), [], 0)

  async function exportData() {
    setBusy(true)
    try {
      const backup = await buildBackup()
      downloadBackup(backup)
      const stats = backup.stats
      const parts = [`${stats.entries} записей`, `${stats.categories} категорий`]
      if (stats.groups) parts.push(`${stats.groups} групп`)
      if (stats.pots) parts.push(`${stats.pots} копилок`)
      if (stats.loans) parts.push(`${stats.loans} долгов`)
      if (stats.productAliases) parts.push(`${stats.productAliases} алиасов`)
      toast.show(`Бэкап сохранён: ${parts.join(', ')}${stats.photosSkipped ? ` · фото не входят (${stats.photosSkipped})` : ''}`)
    } finally {
      setBusy(false)
    }
  }

  async function importData(file: File) {
    setBusy(true)
    try {
      const result = await restoreBackup(file)
      toast.show(
        `Импортировано: ${result.entries} записей, ${result.categories} категорий` +
          (result.productAliases ? `, ${result.productAliases} алиасов` : '') +
          (result.providerRestored ? ' · провайдер восстановлен' : ''),
      )
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Не удалось импортировать бэкап')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gutter pb-4">
      {/* Внешний вид */}
      <section>
        <h2 className="pb-2 text-[13px] text-ink-muted">Оформление</h2>
        <div className="grid grid-cols-3 gap-1 rounded-[var(--r-sm)] bg-surface-2 p-1">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTheme(t.value)
                setThemeMode(t.value)
              }}
              className="relative min-h-11 rounded-[calc(var(--r-sm)-2px)] px-2 text-[14px]"
            >
              {theme === t.value && (
                <motion.span
                  layoutId="theme-pill"
                  className="absolute inset-0 rounded-[calc(var(--r-sm)-2px)] bg-surface"
                  transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <span className={`relative ${theme === t.value ? 'font-medium text-ink' : 'text-ink-muted'}`}>
                {t.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Данные */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Данные</h2>
        <ul className="overflow-hidden rounded-[var(--r-md)] bg-surface">
          <li className="border-b border-line/70">
            <button
              type="button"
              onClick={exportData}
              disabled={busy || count === 0}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2 disabled:opacity-50"
            >
              <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
                <Icon name="download" size={17} />
              </span>
              <span className="flex-1">
                <span className="block text-[16px]">Экспорт в файл</span>
                <span className="block text-[13px] text-ink-muted">Записей: {count}</span>
              </span>
            </button>
          </li>
          <li>
            <label className="flex cursor-pointer items-center gap-3 px-3.5 py-3.5 active:bg-surface-2">
              <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
                <Icon name="upload" size={17} />
              </span>
              <span className="flex-1">
                <span className="block text-[16px]">Импорт из файла</span>
                <span className="block text-[13px] text-ink-muted">Заменит текущие данные бэкапом</span>
              </span>
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void importData(file)
                  e.target.value = ''
                }}
              />
            </label>
          </li>
        </ul>
        <p className="mt-2 text-[13px] leading-[1.45] text-ink-faint">
          Всё хранится только на этом устройстве. Бэкап — единственный способ перенести данные.
          В JSON попадают записи, категории, группы, копилки, долги, чеки, позиции, алиасы товаров
          и настройки (тема и провайдер). Фото чеков в бэкап не входят — они лежат в «Документах».
        </p>
      </section>

      {/* Распознавание чеков: провайдер и ключ задаются в форме */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Распознавание чеков</h2>
        <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
          {active ? (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[16px] text-ink">{active.id}</p>
                  <p className="mt-0.5 truncate text-[13px] text-ink-muted">{active.baseUrl}</p>
                  <p className="mt-0.5 text-[13px] text-ink-faint">
                    {active.type === 'anthropic' ? 'Anthropic' : 'OpenAI'} ·{' '}
                    {active.model.id || 'модель подберётся при проверке'}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setProviderSheetOpen(true)}
                  className="min-h-11 rounded-full bg-surface-2 px-4 text-[14px] text-ink"
                >
                  Изменить
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[13px] leading-[1.45] text-ink-muted">
                Добавьте провайдера: ID, тип endpoint, базовый URL, ключ и модель. Ключ отправляется с
                заголовком Authorization: Bearer.
              </p>
              <button
                type="button"
                onClick={() => setProviderSheetOpen(true)}
                className="mt-3 min-h-11 rounded-full bg-surface-2 px-4 text-[14px] text-ink"
              >
                Другой провайдер
              </button>
            </>
          )}
        </div>
      </section>

      {/* Фото чеков */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Фото чеков</h2>
        <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
          <p className="text-[13px] leading-[1.45] text-ink-muted">
            {supportsNativeArchive()
              ? `В приложении фото чеков сохраняются в папку «${NATIVE_FOLDER_LABEL}» автоматически. Их же можно выбрать при сканировании.`
              : supportsFolderPicker()
                ? photoFolder
                  ? `Снимки сохраняются в папку «${photoFolder}». Её же можно выбрать при сканировании.`
                  : 'Выберите папку — и каждое фото чека будет сохраняться туда автоматически.'
                : 'Этот браузер не умеет писать в папку. На экране чека есть кнопка «Сохранить фото в галерею» — она открывает системное сохранение.'}
          </p>
          {supportsNativeArchive() && (
            <p className="mt-2 text-[13px] leading-[1.45] text-ink-faint">
              Папку выбирать не нужно: путь фиксированный, файлы видны в проводнике и в галерее.
            </p>
          )}
          {supportsFolderPicker() && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const name = await choosePhotoFolder()
                    setPhotoFolder(name)
                    if (name) toast.show(`Папка «${name}» подключена`)
                  } catch {
                    // пользователь закрыл диалог — это не ошибка
                  }
                }}
                className="min-h-11 rounded-full bg-surface-2 px-4 text-[14px] text-ink"
              >
                {photoFolder ? 'Сменить папку' : 'Выбрать папку'}
              </button>
              {photoFolder && (
                <button
                  type="button"
                  onClick={async () => {
                    await forgetPhotoFolder()
                    setPhotoFolder(null)
                    toast.show('Папка отключена')
                  }}
                  className="min-h-11 rounded-full px-3 text-[14px] text-ink-muted"
                >
                  Отключить
                </button>
              )}
            </div>
          )}
          {!supportsFolderPicker() && !supportsNativeArchive() && (
            <p className="mt-2 text-[13px] leading-[1.45] text-ink-faint">
              В APK-сборке снимки будут сразу попадать в галерею, в папку «Сдача».
            </p>
          )}
        </div>
      </section>

      {/* Справочники */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Справочники</h2>
        <ul className="overflow-hidden rounded-[var(--r-md)] bg-surface">
          <li className="border-b border-line/70">
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
            >
              <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
                <Icon name="tag" size={17} />
              </span>
              <span className="flex-1 text-[16px]">Категории</span>
              <Icon name="chevron-right" size={16} className="text-ink-faint" />
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => navigate('/groups')}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
            >
              <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
                <Icon name="receipt" size={17} />
              </span>
              <span className="flex-1 text-[16px]">Группы покупок</span>
              <Icon name="chevron-right" size={16} className="text-ink-faint" />
            </button>
          </li>
        </ul>
      </section>


      <ProviderSheet
        open={providerSheetOpen}
        onClose={() => setProviderSheetOpen(false)}
        provider={active}
        onSaved={(saved) => setActive(saved)}
        onRemoved={() => {
          clearProvider()
          setActive(null)
        }}
      />

      <section className="mt-6 text-center">
        <p className="text-[13px] text-ink-muted">
          Версия {__APP_VERSION__} · сборка {__BUILD_COMMIT__}
        </p>
      </section>
    </div>
  )
}