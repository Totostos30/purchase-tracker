import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { DevPanel } from '@/app/DevPanel'
import { useFeatureStore } from '@/features/settings/featureStore'
import { isOcrModelReady, tesseractSupported, warmUpTesseract } from '@/features/receipts/tesseract'
import {
  choosePhotoFolder,
  forgetPhotoFolder,
  photoFolderName,
  supportsFolderPicker,
} from '@/features/receipts/photoFolder'
import { buildBackup, downloadBackup, restoreBackup } from '@/lib/backup'
import { navigate } from '@/lib/router'
import { getOcrKey, setOcrKey, showDevTools, usingDemoOcrKey } from '@/lib/settings'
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
  const [ocrKey, setOcrKeyState] = useState(getOcrKey())
  const [busy, setBusy] = useState(false)
  const [warm, setWarm] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [warmProgress, setWarmProgress] = useState(0)
  /** Состояние модели читаем из кэша/флага, а не держим только в компоненте */
  const [modelReady, setModelReady] = useState(false)
  const [standalone, setStandalone] = useState(false)
  const [hasServiceWorker, setHasServiceWorker] = useState(false)
  const ready = modelReady || warm === 'done'
  const [photoFolder, setPhotoFolder] = useState<string | null>(null)

  useEffect(() => {
    void photoFolderName().then(setPhotoFolder)
    void isOcrModelReady().then(setModelReady)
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
                ⬇️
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
                ⬆️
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

      {/* Распознавание */}
      <section className="mt-5">
        <h2 className="pb-2 text-[13px] text-ink-muted">Распознавание чеков</h2>
        <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
          <label className="block">
            <span className="text-[13px] text-ink-muted">Ключ OCR.space</span>
            <input
              value={ocrKey}
              onChange={(e) => setOcrKeyState(e.target.value)}
              onBlur={() => {
                setOcrKey(ocrKey)
                toast.show(usingDemoOcrKey() ? 'Используется демо-ключ' : 'Ключ сохранён')
              }}
              placeholder="helloworld"
              spellCheck={false}
              className="mt-1 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 py-2.5 text-[16px] outline-none focus:border-accent"
            />
          </label>
          <p className="mt-2 text-[13px] leading-[1.45] text-ink-muted">
            {usingDemoOcrKey()
              ? 'Сейчас демо-ключ: он работает, но часто упирается в лимит. Свой бесплатный ключ — на ocr.space.'
              : 'Свой ключ. Бесплатный тариф — 25 000 распознаваний в месяц.'}
          </p>

          <div className="mt-3 border-t border-line/70 pt-3">
            <p className="text-[13px] text-ink-muted">Офлайн-распознавание</p>
            <p className="mt-1 text-[13px] leading-[1.45] text-ink-faint">
              Модель ~10 МБ. После загрузки чек распознаётся без интернета, и фото никуда не уходит.
              {!tesseractSupported() && ' Этот браузер так не умеет.'}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={warm === 'loading' || !tesseractSupported()}
                onClick={async () => {
                  setWarm('loading')
                  setWarmProgress(0)
                  try {
                    await warmUpTesseract(setWarmProgress)
                    setWarm('done')
                    setModelReady(true)
                    toast.show('Модель готова: можно распознавать без сети')
                  } catch {
                    setWarm('error')
                    setModelReady(false)
                    toast.show('Не удалось скачать модель. Проверьте интернет.')
                  }
                }}
                className={`min-h-11 rounded-full px-4 text-[14px] disabled:opacity-50 ${
                  ready ? 'bg-transparent text-ink-muted' : 'bg-surface-2 text-ink'
                }`}
              >
                {warm === 'loading'
                  ? `Скачиваем · ${Math.round(warmProgress * 100)}%`
                  : ready
                    ? 'Модель скачана'
                    : warm === 'error'
                      ? 'Повторить загрузку'
                      : 'Скачать модель'}
              </button>

              {ready && (
                <span className="flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px] text-income">
                  <span aria-hidden>✓</span>
                  офлайн готов
                </span>
              )}
            </div>
          </div>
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
                🏷️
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
                🗂️
              </span>
              <span className="flex-1 text-[16px]">Группы покупок</span>
              <Icon name="chevron-right" size={16} className="text-ink-faint" />
            </button>
          </li>
        </ul>
      </section>

      {showDevTools() && <DevPanel />}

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
