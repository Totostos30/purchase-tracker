import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import { resetAllData } from '@/db/reset'
import { buildBackup, inspectBackup, restoreBackup, type BackupPreview } from '@/lib/backup'
import {
  backupFolderName,
  deliverBackup,
  importCopyName,
  readLastBackupAt,
  saveBackupToFolder,
} from '@/lib/backupFiles'
import {
  periodLabel,
  readAutoBackupPrefs,
  runAutoBackup,
  writeAutoBackupPrefs,
  type AutoBackupPeriod,
  type AutoBackupPrefs,
} from '@/lib/autoBackup'
import { BackupSheet } from '@/features/settings/BackupSheet'
import { FamilySheet } from '@/features/family/FamilySheet'
import { navigate } from '@/lib/router'
import { getThemeMode, getThemePalette, setThemeMode, setThemePalette, THEME_PALETTES, type ThemeMode, type ThemePaletteId } from '@/lib/theme'
import { CURRENCIES, setCurrency, useCurrency } from '@/lib/currency'
import { Icon } from '@/ui/Icon'
import { HScrollRow } from '@/ui/HScrollRow'
import { useReveal } from '@/ui/useReveal'
import { ProviderSheet } from '@/features/providers/ProviderSheet'
import { UpdateBlock } from '@/features/updates/UpdateBlock'
import { activeProvider, clearProvider, maskKey } from '@/lib/providers'
import { clearErrors, readErrors, type ErrorRecord } from '@/lib/errorLog'
import {
  clearOldPhotos,
  humanBytes,
  photoUsage,
  storageStatus,
  type PhotoUsage,
  type StorageStatus,
} from '@/lib/storage'
import { toast } from '@/ui/toastStore'
import { tapHaptic } from '@/lib/haptics'
import { RELEASE_NOTE } from '@/config/release'

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Системная' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
]

const PERIOD_CHIPS: { value: AutoBackupPeriod; label: string }[] = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
]

/** Фото чеков старше этого срока можно удалить: остальные не трогаем */
const PHOTO_MAX_AGE_MONTHS = 6
const PHOTO_MAX_AGE_LABEL = 'старше 6 месяцев'

/** Сколько секунд кнопка сброса остаётся заблокированной: защита от случайного тапа */
const RESET_COUNTDOWN = 5


export function SettingsPage() {
  const currency = useCurrency()
  const reduced = useReducedMotion()
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode())
  const [palette, setPalette] = useState<ThemePaletteId>(getThemePalette())
  const [busy, setBusy] = useState(false)
  const [backupSheetOpen, setBackupSheetOpen] = useState(false)
  /** Выбранный бэкап: сначала показываем, что он заменит */
  const [pendingImport, setPendingImport] = useState<{
    file: File
    preview: BackupPreview
    /** файл уже лежит в папке приложения — копировать не нужно */
    fromFolder: boolean
  } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingImportRef = useReveal<HTMLDivElement>(Boolean(pendingImport))
  const [autoBackup, setAutoBackup] = useState<AutoBackupPrefs>(() => readAutoBackupPrefs())
  const autoPeriodRef = useReveal<HTMLDivElement>(autoBackup.enabled)
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => readLastBackupAt())
  /** Счётчики для «Покупок и чеков»: сразу видно, что лежит в справочниках */
  const categoryCount = useLiveQuery(() => db.categories.count(), [], 0)
  const groupCount = useLiveQuery(() => db.groups.count(), [], 0)
  const familyCount = useLiveQuery(
    () => db.familyMembers.where('archived').equals(0).count(),
    [],
    0,
  )
  const [importing, setImporting] = useState(false)
  const [providerSheetOpen, setProviderSheetOpen] = useState(false)
  const [familySheetOpen, setFamilySheetOpen] = useState(false)
  const [active, setActive] = useState(() => activeProvider())

  /* Место на устройстве и фото чеков */
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [photos, setPhotos] = useState<PhotoUsage | null>(null)
  const [pendingMonths, setPendingMonths] = useState<number | null>(null)
  const [cleaning, setCleaning] = useState(false)

  /* Журнал ошибок: показываем, только если что-то падало */
  const [errors, setErrors] = useState<ErrorRecord[]>(() => readErrors())

  /* Сброс данных: сначала предупреждение, потом таймер, потом кнопка активна */
  const [resetStep, setResetStep] = useState<'idle' | 'warn'>('idle')
  const [resetLeft, setResetLeft] = useState(RESET_COUNTDOWN)
  const [resetting, setResetting] = useState(false)

  const count = useLiveQuery(() => db.entries.count(), [], 0)

  // Обратный отсчёт: кнопка «Сбросить данные» оживает через 5 секунд
  useEffect(() => {
    if (resetStep !== 'warn') return
    setResetLeft(RESET_COUNTDOWN)
    const timer = setInterval(() => {
      setResetLeft((left) => (left > 0 ? left - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [resetStep])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [status, usage] = await Promise.all([storageStatus(), photoUsage()])
      if (cancelled) return
      setStorage(status)
      setPhotos(usage)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  async function exportData() {
    setBusy(true)
    try {
      const backup = await buildBackup()
      const delivery = await deliverBackup(JSON.stringify(backup, null, 2))
      if (delivery === 'cancelled') {
        toast.show('Сохранение отменено — бэкап не создан')
        return
      }
      const stats = backup.stats
      const parts = [`${stats.entries} записей`, `${stats.categories} категорий`]
      if (stats.groups) parts.push(`${stats.groups} групп`)
      if (stats.pots) parts.push(`${stats.pots} копилок`)
      if (stats.loans) parts.push(`${stats.loans} долгов`)
      if (stats.productAliases) parts.push(`${stats.productAliases} алиасов`)
      const tail = `${stats.photosSkipped ? ` · фото не входят (${stats.photosSkipped})` : ''} · ключ ИИ не входит`
      const folder = delivery === 'folder' ? await backupFolderName() : null
      setLastBackupAt(readLastBackupAt())
      toast.show(
        delivery === 'folder'
          ? `Бэкап в «${folder ?? 'папке бэкапов'}»: ${parts.join(', ')}${tail}`
          : `Бэкап сохранён в «Загрузки»: ${parts.join(', ')}${tail}`,
      )
    } finally {
      setBusy(false)
    }
  }

  /** Файл выбран: читаем его и показываем предупреждение, а не заменяем сразу */
  async function pickImport(file: File, fromFolder = false) {
    try {
      const preview = await inspectBackup(file)
      setPendingImport({ file, preview, fromFolder })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Не удалось прочитать бэкап')
    }
  }

  async function confirmImport() {
    if (!pendingImport || importing) return
    setImporting(true)
    try {
      const { file, fromFolder } = pendingImport
      const result = await restoreBackup(file)
      const restoredTheme = getThemeMode()
      const restoredPalette = getThemePalette()
      setTheme(restoredTheme)
      setThemeMode(restoredTheme)
      setPalette(restoredPalette)
      setThemePalette(restoredPalette)

      // Импорт «с устройства»: кладём копию в папку приложения, чтобы список
      // бэкапов и хранилище не расходились
      let copied = false
      if (!fromFolder) {
        try {
          copied = await saveBackupToFolder(importCopyName(file.name), await file.text())
        } catch {
          copied = false
        }
      }

      tapHaptic('light')
      setPendingImport(null)
      toast.show(
        `Импортировано: ${result.entries} записей, ${result.categories} категорий` +
          (result.productAliases ? `, ${result.productAliases} алиасов` : '') +
          (result.providerRestored ? ' · провайдер восстановлен' : '') +
          (result.providerKeyDropped ? ' · ключ введите заново' : '') +
          (copied ? ' · копия в папке' : ''),
      )
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Не удалось импортировать бэкап')
    } finally {
      setImporting(false)
    }
  }

  /** Автосохранение: включили — сразу делаем первую копию */
  async function toggleAutoBackup() {
    const updated = { ...autoBackup, enabled: !autoBackup.enabled }
    writeAutoBackupPrefs(updated)
    setAutoBackup(updated)
    if (!updated.enabled) return

    const result = await runAutoBackup(Date.now(), true)
    setAutoBackup(readAutoBackupPrefs())
    setLastBackupAt(readLastBackupAt())
    if (result.status === 'saved') {
      toast.show(`Автокопия создана: ${result.entries ?? 0} записей`)
    } else if (result.status === 'failed') {
      toast.show('Не удалось сохранить автокопию — проверьте папку бэкапов')
    }
  }

  function changeAutoPeriod(period: AutoBackupPeriod) {
    const updated = { ...autoBackup, period }
    writeAutoBackupPrefs(updated)
    setAutoBackup(updated)
  }

  async function cleanPhotos(months: number) {    setCleaning(true)
    try {
      const result = await clearOldPhotos(months)
      toast.show(
        result.removed === 0
          ? 'Фото старше этого срока нет'
          : `Удалено фото: ${result.removed} · освобождено ${humanBytes(result.freedBytes)}`,
      )
      setPhotos(await photoUsage())
      setStorage(await storageStatus())
    } catch {
      toast.show('Не удалось удалить фото')
    } finally {
      setCleaning(false)
      setPendingMonths(null)
    }
  }

  /** Сброс всех данных: кнопка активна только после обратного отсчёта */
  async function resetData() {
    if (resetLeft > 0 || resetting) return
    setResetting(true)
    try {
      const result = await resetAllData()
      tapHaptic('medium')
      setResetStep('idle')
      toast.show(
        `Данные сброшены: удалено ${result.entries} записей` +
          (result.photos ? ` и ${result.photos} фото` : ''),
      )
      setPhotos(await photoUsage())
      setStorage(await storageStatus())
    } catch {
      toast.show('Не удалось сбросить данные')
    } finally {
      setResetting(false)
    }
  }

  const lastError = errors[0]
  function lastCopyText(): string {
    const when = lastBackupAt
      ? new Date(lastBackupAt).toLocaleString('ru-RU', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null
    const auto = autoBackup.enabled
      ? `авто раз в ${periodLabel(autoBackup.period)}`
      : 'автосохранение выключено'
    return `${when ? `Последняя копия: ${when}` : 'Копий ещё не было'} · ${auto}`
  }


  return (
    <div className="gutter pb-4">
      {/* Валюта: ИИ не всегда понимает, в чём чек, поэтому задаём заранее.
          Шестнадцать валют в одну строку с горизонтальной прокруткой — колесом и пальцем. */}
      <section className="mt-5">
        <h2 className="pb-2 text-caption text-ink-muted">Основное</h2>
        <h3 className="pb-2 text-caption text-ink-faint">Валюта</h3>
        <p className="pb-2 text-caption leading-[1.45] text-ink-muted">
          Символ подставляется в историю, статистику и суммы. Сами числа не пересчитываются.
        </p>
        <HScrollRow
          label="Валюта"
          style={{
            marginInline: 'calc(var(--gutter) * -1)',
            paddingInline: 'var(--gutter)',
            paddingBottom: 4,
          }}
        >
          <ul className="flex w-max flex-nowrap gap-1.5">
            {CURRENCIES.map((item) => {
              const isActive = currency.code === item.code
              return (
                <li key={item.code} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setCurrency(item.code)}
                    aria-pressed={isActive}
                    aria-label={`${item.title} (${item.code})`}
                    className={`flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-small transition-colors duration-150 ${
                      isActive ? 'bg-accent text-accent-ink' : 'bg-surface text-ink-muted'
                    }`}
                  >
                    <span className="tnum">{item.symbol}</span>
                    {item.code}
                  </button>
                </li>
              )
            })}
          </ul>
        </HScrollRow>

        <h3 className="mt-4 pb-2 text-caption text-ink-faint">Оформление</h3>
        <div
          role="group"
          aria-label="Оформление"
          className="grid grid-cols-3 gap-1 rounded-sm bg-surface-2 p-1"
        >
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={theme === t.value}
              onClick={() => {
                setTheme(t.value)
                setThemeMode(t.value)
              }}
              className="relative min-h-11 rounded-[calc(var(--r-sm)-2px)] px-2 text-small"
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

        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-caption text-ink-muted">Палитра</span>
            <span className="text-caption text-ink-faint">
              {THEME_PALETTES.find((item) => item.id === palette)?.name}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Цветовая палитра: 5 светлых и 5 тёмных вариантов"
            className="mt-2 flex items-center justify-between gap-1"
          >
            {THEME_PALETTES.map((item) => {
              const active = palette === item.id
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`Палитра «${item.name}»`}
                  onClick={() => {
                    setPalette(item.id)
                    setThemePalette(item.id)
                  }}
                  whileTap={reduced ? undefined : { scale: 0.82 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 520, damping: 24 }
                  }
                  className="relative grid size-11 place-items-center rounded-full"
                >
                  <span
                    aria-hidden
                    className={`block size-9 rounded-full border-2 transition-colors duration-150 ${
                      active ? 'border-accent' : 'border-line-strong'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${item.light[0]} 0 36%, ${item.light[2]} 36% 50%, ${item.dark[0]} 50% 86%, ${item.dark[2]} 86% 100%)`,
                    }}
                  />
                  {active && (
                    <motion.span
                      layoutId="palette-ring"
                      aria-hidden
                      className="pointer-events-none absolute inset-0 rounded-full border-2 border-accent"
                      transition={
                        reduced
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 460, damping: 34 }
                      }
                    />
                  )}
                </motion.button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Справочники */}
      <section className="mt-5">
        <h2 className="pb-2 text-caption text-ink-muted">Покупки и чеки</h2>
        <h3 className="pb-2 text-caption text-ink-faint">Справочники</h3>
        <ul className="overflow-hidden rounded-md bg-surface">
          <li className="border-b border-line/70">
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
            >
              <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-body" aria-hidden>
                <Icon name="tag" size={16} />
              </span>
              <span className="flex-1">
                <span className="block text-body">Категории</span>
                <span className="block text-caption text-ink-muted">Всего: {categoryCount ?? 0}</span>
              </span>
              <Icon name="chevron-right" size={16} className="text-ink-faint" />
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => navigate('/groups')}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
            >
              <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-body" aria-hidden>
                <Icon name="receipt" size={16} />
              </span>
              <span className="flex-1">
                <span className="block text-body">Группы покупок</span>
                <span className="block text-caption text-ink-muted">Всего: {groupCount ?? 0}</span>
              </span>
              <Icon name="chevron-right" size={16} className="text-ink-faint" />
            </button>
          </li>
          <li className="border-t border-line/70">
            <button
              type="button"
              onClick={() => setFamilySheetOpen(true)}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
            >
              <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-body" aria-hidden>
                <Icon name="users" size={16} />
              </span>
              <span className="flex-1">
                <span className="block text-body">Семья</span>
                <span className="block text-caption text-ink-muted">Всего: {familyCount ?? 0}</span>
              </span>
              <Icon name="chevron-right" size={16} className="text-ink-faint" />
            </button>
          </li>
        </ul>

        <h3 className="mt-4 pb-2 text-caption text-ink-faint">Распознавание чеков</h3>
        <div className="rounded-md bg-surface px-3.5 py-3">
          {active ? (
            <>
              <p className="text-caption text-accent">Подключён</p>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-body text-ink">{active.id}</p>
                  <p className="mt-0.5 truncate text-caption text-ink-muted">{active.baseUrl}</p>
                  <p className="mt-0.5 text-caption text-ink-faint">
                    {active.type === 'anthropic' ? 'Anthropic' : 'OpenAI'} ·{' '}
                    {active.model.id || 'модель подберётся при проверке'}
                  </p>
                  <p className="mt-0.5 text-caption text-ink-faint">
                    Ключ: <span className="tnum">{maskKey(active.apiKey) || 'не задан'}</span>
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setProviderSheetOpen(true)}
                  className="min-h-11 rounded-full bg-surface-2 px-4 text-small text-ink"
                >
                  Изменить
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-caption leading-[1.45] text-ink-muted">
                Добавьте провайдера: ID, тип endpoint, базовый URL, ключ и модель. Ключ отправляется с
                заголовком Authorization: Bearer и хранится только на этом устройстве.
              </p>
              <button
                type="button"
                onClick={() => setProviderSheetOpen(true)}
                className="mt-3 min-h-11 rounded-full bg-surface-2 px-4 text-small text-ink"
              >
                Другой провайдер
              </button>
            </>
          )}
        </div>
      </section>

      {/* Данные */}
      <section className="mt-5">
        <h2 className="pb-2 text-caption text-ink-muted">Данные и память</h2>
        <ul className="overflow-hidden rounded-md bg-surface">
          <li className="border-b border-line/70">
            <button
              type="button"
              onClick={exportData}
              disabled={busy || count === 0}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2 disabled:opacity-50"
            >
              <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-body" aria-hidden>
                <Icon name="download" size={16} />
              </span>
              <span className="flex-1">
                <span className="block text-body">Экспорт в файл</span>
                <span className="block text-caption text-ink-muted">
                  Записей: {count} · только на устройстве
                </span>
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => setBackupSheetOpen(true)}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
            >
              <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-body" aria-hidden>
                <Icon name="upload" size={16} />
              </span>
              <span className="flex-1">
                <span className="block text-body">Импорт из файла</span>
                <span className="block text-caption text-ink-muted">
                  Папка бэкапов или файл с устройства
                </span>
              </span>
            </button>
          </li>
          <li className="border-t border-line/70">
            <div className="flex items-center gap-3 px-3.5 py-3.5">
              <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-body" aria-hidden>
                <Icon name="calendar" size={16} />
              </span>
              <span className="flex-1">
                <span className="block text-body">Автосохранение</span>
                <span className="block text-caption text-ink-muted">
                  {autoBackup.enabled
                    ? `Копия в папку бэкапов раз в ${periodLabel(autoBackup.period)}`
                    : 'Копия в папку бэкапов по расписанию'}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoBackup.enabled}
                aria-label="Автосохранение"
                onClick={() => void toggleAutoBackup()}
                className="relative -mr-2 grid h-11 w-14 shrink-0 place-items-center"
              >
                <span
                  className={`relative h-7 w-12 rounded-full transition-colors ${
                    autoBackup.enabled ? 'bg-accent' : 'bg-line'
                  }`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.18)] transition-transform ${
                      autoBackup.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
            {autoBackup.enabled && (
              <div ref={autoPeriodRef} className="border-t border-line/50 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-caption text-ink-muted">Период</span>
                  <div
                    role="group"
                    aria-label="Период автосохранения"
                    className="flex gap-1.5"
                  >
                    {PERIOD_CHIPS.map((chip) => {
                      const active = autoBackup.period === chip.value
                      return (
                        <button
                          key={chip.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => changeAutoPeriod(chip.value)}
                          className={`min-h-11 rounded-full px-3.5 text-caption transition-colors duration-150 ${
                            active
                              ? 'bg-accent font-medium text-accent-ink'
                              : 'bg-surface-2 text-ink-muted'
                          }`}
                        >
                          {chip.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </li>
        </ul>
        <p className="mt-2 text-caption leading-[1.4] text-ink-faint">{lastCopyText()}</p>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void pickImport(file, false)
            e.target.value = ''
          }}
        />

        {/* Импорт: сначала показываем, что именно заменит текущие данные */}
        {pendingImport && (
          <div
            ref={pendingImportRef}
            role="alert"
            className="mt-3 rounded-md border border-line-strong bg-surface px-3.5 py-3"
          >
            <p className="text-small font-medium text-ink">Заменить текущие данные?</p>
            <p className="mt-1 text-caption leading-[1.45] text-ink-muted">
              {pendingImport.preview.entries} записей, {pendingImport.preview.categories} категорий
              {pendingImport.preview.groups ? `, ${pendingImport.preview.groups} групп` : ''}
              {pendingImport.preview.pots ? `, ${pendingImport.preview.pots} копилок` : ''}
              {pendingImport.preview.loans ? `, ${pendingImport.preview.loans} долгов` : ''}
              {pendingImport.preview.regulars
                ? `, ${pendingImport.preview.regulars} регулярных`
                : ''}
              {pendingImport.preview.exportedAt
                ? ` · от ${new Date(pendingImport.preview.exportedAt).toLocaleDateString('ru-RU', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}`
                : ''}
            </p>
            <p className="mt-1 text-micro leading-[1.4] text-ink-faint">
              Записи, категории, группы, копилки, долги, чеки и фото будут заменены. Отменить
              импорт будет нельзя, поэтому сначала проверьте файл.
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => void confirmImport()}
                className="min-h-11 flex-1 rounded-full bg-danger px-3 text-small font-medium text-ink-inverse disabled:opacity-50"
              >
                {importing ? 'Импортируем…' : 'Заменить данные'}
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => setPendingImport(null)}
                className="min-h-11 rounded-full px-4 text-small text-ink-muted disabled:opacity-50"
              >
                Отмена
              </button>
            </div>
          </div>
        )}

        <h3 className="mt-4 pb-2 text-caption text-ink-faint">Память и фото</h3>
        <div className="rounded-md bg-surface px-3.5 py-3">
          <p className="text-body text-ink">
            {storage?.supported
              ? `Занято ${humanBytes(storage.usageBytes)}${storage.quotaBytes ? ` из ${humanBytes(storage.quotaBytes)}` : ''}`
              : 'Размер хранилища недоступен'}
          </p>
          <p className="mt-0.5 text-caption leading-[1.45] text-ink-muted">
            {storage?.persisted
              ? 'Хранилище закреплено: система не удалит данные, чтобы освободить место.'
              : 'Хранилище не закреплено — при нехватке места система может удалить данные. Держите бэкап.'}
          </p>

          <p className="mt-3 text-caption text-ink">
            Фото чеков: {photos ? `${photos.count} · ${humanBytes(photos.bytes)}` : 'считаем…'}
          </p>

          {pendingMonths === null ? (
            <div className="mt-2">
              <button
                type="button"
                disabled={cleaning || !photos?.count}
                onClick={() => setPendingMonths(PHOTO_MAX_AGE_MONTHS)}
                className="min-h-11 rounded-full bg-surface-2 px-3.5 text-caption text-ink disabled:opacity-50"
              >
                Очистить {PHOTO_MAX_AGE_LABEL}
              </button>
            </div>
          ) : (
            <div className="mt-2 rounded-sm bg-surface-2 px-3 py-2.5">
              <p className="text-caption leading-[1.45] text-ink">
                Удалить фото чеков {PHOTO_MAX_AGE_LABEL}? Сами покупки и чеки останутся — освободится
                место.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={cleaning}
                  onClick={() => void cleanPhotos(pendingMonths)}
                  className="min-h-11 flex-1 rounded-full bg-accent px-3 text-small font-medium text-accent-ink disabled:opacity-50"
                >
                  {cleaning ? 'Удаляем…' : 'Удалить'}
                </button>
                <button
                  type="button"
                  disabled={cleaning}
                  onClick={() => setPendingMonths(null)}
                  className="min-h-11 rounded-full px-4 text-small text-ink-muted disabled:opacity-50"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Обновления: UpdateBlock сам рисует заголовок и карточку */}
      <UpdateBlock />
      <p className="mt-2 text-center text-caption text-ink-muted">
        Версия {__APP_VERSION__} · сборка {__BUILD_COMMIT__}
        {RELEASE_NOTE ? (
          <>
            {' '}
            · <span className="text-accent">{RELEASE_NOTE}</span>
          </>
        ) : null}
      </p>

      {/* Журнал ошибок: если приложение падало, здесь есть что показать */}
      {lastError && (
        <section className="mt-5">
          <h2 className="pb-2 text-caption text-ink-muted">Диагностика</h2>
          <div className="rounded-md bg-surface px-3.5 py-3">
            <p className="text-caption leading-[1.45] text-ink">
              {lastError.message}
            </p>
            <p className="mt-1 text-micro text-ink-faint">
              {lastError.where} ·{' '}
              {new Date(lastError.at).toLocaleString('ru-RU', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
              {errors.length > 1 ? ` · всего записей: ${errors.length}` : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                clearErrors()
                setErrors([])
                toast.show('Журнал ошибок очищен')
              }}
              className="mt-2 min-h-11 rounded-full bg-surface-2 px-4 text-small text-ink"
            >
              Очистить журнал
            </button>
          </div>
        </section>
      )}


      {/* Опасная зона: только осознанно и после бэкапа */}
      <section className="mt-7">
        <h2 className="pb-2 text-caption text-ink-muted">Опасная зона</h2>
        {/* Сброс: первый тап — предупреждение, второй — только после отсчёта */}
        {resetStep === 'idle' ? (
          <button
            type="button"
            onClick={() => setResetStep('warn')}
            disabled={busy}
            className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-danger/40 px-4 text-small text-danger active:bg-danger/10 disabled:opacity-50"
          >
            <Icon name="trash" size={16} />
            Сбросить данные
          </button>
        ) : (
          <div
            role="alert"
            className="mt-3 rounded-md border border-danger/40 bg-surface px-3.5 py-3"
          >
            <p className="text-small font-medium text-ink">Удалить все данные?</p>
            <p className="mt-1 text-caption leading-[1.45] text-ink-muted">
              Записи, группы, копилки, долги, чеки, позиции, фото и семья удалятся безвозвратно.
              Категории вернутся к стандартным. Тема, валюта и провайдер останутся.
            </p>
            <p className="mt-1 text-micro leading-[1.4] text-ink-faint">
              Действие необратимо — сначала лучше сделать бэкап.
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                disabled={resetLeft > 0 || resetting}
                onClick={() => void resetData()}
                className="min-h-11 flex-1 rounded-full bg-danger px-3 text-small font-medium text-ink-inverse disabled:opacity-50"
              >
                {resetting
                  ? 'Сбрасываем…'
                  : resetLeft > 0
                    ? `Сбросить через ${resetLeft} с`
                    : 'Сбросить данные'}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetStep('idle')}
                className="min-h-11 rounded-full px-4 text-small text-ink-muted disabled:opacity-50"
              >
                Отмена
              </button>
            </div>
          </div>
        )}
      </section>

      <BackupSheet
        open={backupSheetOpen}
        onClose={() => setBackupSheetOpen(false)}
        onRestore={(file) => {
          setBackupSheetOpen(false)
          void pickImport(file, true)
        }}
        onExport={() => void exportData()}
        onPickDevice={() => {
          // Клик по скрытому input — внутри жеста, иначе Android не откроет выбор
          fileInputRef.current?.click()
          setBackupSheetOpen(false)
        }}
      />

      <FamilySheet open={familySheetOpen} onClose={() => setFamilySheetOpen(false)} />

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


    </div>
  )
}
