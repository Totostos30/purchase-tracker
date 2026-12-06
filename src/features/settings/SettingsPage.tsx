import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { useFeatureStore } from '@/features/settings/featureStore'
import {
  choosePhotoFolder,
  forgetPhotoFolder,
  photoFolderName,
  supportsFolderPicker,
} from '@/features/receipts/photoFolder'
import { checkAiKey } from '@/features/receipts/vision'
import { buildBackup, downloadBackup, restoreBackup } from '@/lib/backup'
import { navigate } from '@/lib/router'
import { aiKeySource, getAiKey, getAiModel, setAiKey, setAiModel } from '@/lib/settings'
import { getThemeMode, setThemeMode, type ThemeMode } from '@/lib/theme'
import { Icon } from '@/ui/Icon'
import { toast } from '@/ui/toastStore'

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Системная' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
]

const SECTIONS = [
  { id: 'money', label: 'Деньги', hint: 'Доходы, накопления и долги' },
  { id: 'stats', label: 'Статистика', hint: 'Графики и инсайты' },
] as const

export function SettingsPage() {
  const reduced = useReducedMotion()
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode())
  const [aiKey, setAiKeyState] = useState(() => getAiKey())
  const [aiModel, setAiModelState] = useState(() => getAiModel())
  const [aiStatus, setAiStatus] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Состояние модели читаем из кэша/флага, а не держим только в компоненте */
  const [standalone, setStandalone] = useState(false)
  const [hasServiceWorker, setHasServiceWorker] = useState(false)
  const [photoFolder, setPhotoFolder] = useState<string | null>(null)

  useEffect(() => {
    void photoFolderName().then(setPhotoFolder)
    setStandalone(
      window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone),
    )
    setHasServiceWorker('serviceWorker' in navigator)
  }, [])
  const disabled = useFeatureStore((s) => s.disabled)
  const toggle = useFeatureStore((s) => s.toggle)

  const count = useLiveQuery(() => db.entries.count(), [], 0)

  async function exportData() {
    setBusy(true)
    try {
      const backup = await buildBackup()
      downloadBackup(backup)
      toast.show(`Бэкап сохранён: ${backup.tables.entries.length} записей`)
    } finally {
      setBusy(false)
    }
  }

  async function importData(file: File) {
    setBusy(true)
    try {
      const result = await restoreBackup(file)
      toast.show(`Импортировано записей: ${result.entries}`)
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
          Всё хранится только в этом браузере. Бэкап — единственный способ перенести данные на другое
          устройство.
        </p>
      </section>

      {/* Распознавание чеков — мультимодальная модель через anymodel.org */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Распознавание чеков</h2>
        <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
          <label className="block">
            <span className="text-[13px] text-ink-muted">Ключ anymodel.org</span>
            <input
              value={aiKey}
              onChange={(e) => {
                setAiKeyState(e.target.value)
                setAiStatus(null)
              }}
              onBlur={() => {
                setAiKey(aiKey)
                setAiStatus(null)
              }}
              placeholder="sk-..."
              spellCheck={false}
              autoComplete="off"
              className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none focus:border-accent"
            />
          </label>

          <label className="mt-3 block">
            <span className="text-[13px] text-ink-muted">Модель (необязательно)</span>
            <input
              value={aiModel}
              onChange={(e) => {
                setAiModelState(e.target.value)
                setAiStatus(null)
              }}
              onBlur={() => setAiModel(aiModel)}
              placeholder="найдём Nemotron автоматически"
              spellCheck={false}
              autoComplete="off"
              className="mt-1 min-h-11 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[14px] outline-none focus:border-accent"
            />
          </label>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checking}
              onClick={async () => {
                setChecking(true)
                setAiStatus(null)
                try {
                  setAiKey(aiKey)
                  setAiModel(aiModel)
                  const model = await checkAiKey()
                  setAiModelState(model)
                  setAiStatus('Ключ работает · модель: ' + model)
                  toast.show('Ключ работает')
                } catch (error) {
                  setAiStatus(error instanceof Error ? error.message : 'Ключ не проверен')
                } finally {
                  setChecking(false)
                }
              }}
              className="min-h-11 rounded-full bg-surface-2 px-4 text-[14px] text-ink disabled:opacity-50"
            >
              {checking ? 'Проверяем…' : 'Проверить ключ'}
            </button>
            <span className="text-[13px] text-ink-faint">
              {aiKeySource() === 'file'
                ? 'ключ из файла .env.local'
                : aiKeySource() === 'settings'
                  ? 'ключ сохранён в приложении'
                  : 'ключ не задан'}
            </span>
          </div>

          {aiStatus && (
            <p className="mt-2 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-ink-muted">
              {aiStatus}
            </p>
          )}

          <p className="mt-2 text-[13px] leading-[1.45] text-ink-faint">
            Чек распознаёт мультимодальная модель (Nemotron Omni) через anymodel.org. Фото уходит в
            сервис только на время распознавания. Ключ можно положить в файл{' '}
            <code className="text-ink-muted">.env.local</code>: строка{' '}
            <code className="text-ink-muted">VITE_ANYMODEL_KEY=...</code>, тогда вводить его здесь не нужно.
          </p>
        </div>
      </section>

      {/* Фото чеков */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Фото чеков</h2>
        <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
          <p className="text-[13px] leading-[1.45] text-ink-muted">
            {supportsFolderPicker()
              ? photoFolder
                ? `Снимки сохраняются в папку «${photoFolder}». Её же можно выбрать при сканировании.`
                : 'Выберите папку — и каждое фото чека будет сохраняться туда автоматически.'
              : 'Этот браузер не умеет писать в папку. На экране чека есть кнопка «Сохранить фото в галерею» — она открывает системное сохранение.'}
          </p>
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
          {!supportsFolderPicker() && (
            <p className="mt-2 text-[13px] leading-[1.45] text-ink-faint">
              В APK-сборке снимки будут сразу попадать в галерею, в папку «Сдача».
            </p>
          )}
        </div>
      </section>

      {/* Разделы */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Разделы</h2>
        <ul className="overflow-hidden rounded-[var(--r-md)] bg-surface">
          {SECTIONS.map((section, i) => {
            const enabled = !disabled.includes(section.id)
            return (
              <li key={section.id} className={i < SECTIONS.length - 1 ? 'border-b border-line/70' : ''}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => toggle(section.id)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                >
                  <span className="flex-1">
                    <span className="block text-[16px]">{section.label}</span>
                    <span className="block text-[13px] text-ink-muted">{section.hint}</span>
                  </span>
                  <span
                    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                      enabled ? 'bg-accent' : 'bg-surface-2'
                    }`}
                    aria-hidden
                  >
                    <motion.span
                      className="absolute top-1 size-5 rounded-full bg-surface shadow-sm"
                      animate={{ left: enabled ? 24 : 4 }}
                      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 32 }}
                    />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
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


      <section className="mt-6 text-center">
        <p className="text-[13px] text-ink-muted">
          Версия {__APP_VERSION__} · сборка {__BUILD_COMMIT__}
        </p>
        <p className="mt-0.5 text-[13px] leading-[1.45] text-ink-faint">
          {new Date(__BUILD_TIME__).toLocaleString('ru-RU', {
            day: 'numeric',
            month: 'long',
            hour: '2-digit',
            minute: '2-digit',
          })}
          {standalone ? ' · установлено как приложение' : ' · открыто в браузере'}
        </p>
        {hasServiceWorker && (
          <button
            type="button"
            onClick={async () => {
              try {
                const registration = await navigator.serviceWorker.getRegistration()
                await registration?.update()
                toast.show('Проверяю обновление…')
                setTimeout(() => window.location.reload(), 1500)
              } catch {
                toast.show('Не удалось проверить обновление')
              }
            }}
            className="mt-3 min-h-11 rounded-full bg-surface-2 px-4 text-[14px] text-ink"
          >
            Проверить обновление
          </button>
        )}
        <p className="mt-2 text-[13px] text-ink-faint">Данные не покидают устройство</p>
      </section>
    </div>
  )
}