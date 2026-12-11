import { db } from '@/db/db'
import { seedCategories } from '@/db/seed'
import { migrateIcon } from '@/db/migrate'
import { fromISODate, todayISO } from '@/lib/date'
import type {
  Category,
  Entry,
  Group,
  Loan,
  Pot,
  ProductAlias,
  Receipt,
  ReceiptItem,
  Regular,
  FamilyMember,
  FamilyShare,
} from '@/db/types'
import type { Provider, PublicProvider } from '@/lib/providers'
import { publicProvider } from '@/lib/providers'

/**
 * Бэкап без сервера: один JSON-файл со всеми таблицами и настройками.
 *
 * Не попадают только фото чеков (тяжёлые бинарники) и служебные строки
 * настроек с handle папки — они не сериализуются в JSON. Всё остальное:
 * записи, категории, группы, копилки, долги, чеки, позиции чеков, алиасы
 * товаров, тема, провайдер распознавания и скрытые разделы.
 *
 * Ключ ИИ-провайдера в бэкап НЕ входит: файл пересылают в мессенджеры и облако,
 * а ключ — личный секрет. Экспортируется только описание провайдера.
 *
 * Импорт проверяет данные, а не верит файлу на слово: битый бэкап не должен
 * оставить базу без категорий или с записями без даты.
 */

export const EXPORT_VERSION = 4

/** Настройки, которые живут в localStorage и тоже должны переезжать */
export interface BackupPrefs {
  theme?: string
  palette?: string
  currency?: string
  disabledSections?: string[]
  /** Провайдер без ключа: секрет остаётся на устройстве */
  provider?: PublicProvider | null
}

export interface BackupStats {
  entries: number
  categories: number
  groups: number
  pots: number
  loans: number
  receipts: number
  receiptItems: number
  productAliases: number
  regulars: number
  familyMembers: number
  familyShares: number
  /** Фото чеков не входят в бэкап — показываем, сколько их было */
  photosSkipped: number
}

export interface BackupFile {
  app: 'purchase-tracker'
  version: number
  exportedAt: string
  tables: {
    entries: Entry[]
    categories: Category[]
    groups: Group[]
    pots: Pot[]
    loans: Loan[]
    receipts: Receipt[]
    receiptItems: ReceiptItem[]
    productAliases: ProductAlias[]
    regulars: Regular[]
    familyMembers: FamilyMember[]
    familyShares: FamilyShare[]
  }
  prefs: BackupPrefs
  stats: BackupStats
}

export async function buildBackup(): Promise<BackupFile> {
  const [
    entries,
    categories,
    groups,
    pots,
    loans,
    receipts,
    receiptItems,
    productAliases,
    regulars,
    familyMembers,
    familyShares,
    photosCount,
  ] = await Promise.all([
    db.entries.toArray(),
    db.categories.toArray(),
    db.groups.toArray(),
    db.pots.toArray(),
    db.loans.toArray(),
    db.receipts.toArray(),
    db.receiptItems.toArray(),
    db.productAliases.toArray(),
    db.regulars.toArray(),
    db.familyMembers.toArray(),
    db.familyShares.toArray(),
    db.photos.count(),
  ])

  const tables = {
    entries,
    categories,
    groups,
    pots,
    loans,
    receipts,
    receiptItems,
    productAliases,
    regulars,
    familyMembers,
    familyShares,
  }

  return {
    app: 'purchase-tracker',
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
    prefs: readPrefs(),
    stats: {
      entries: entries.length,
      categories: categories.length,
      groups: groups.length,
      pots: pots.length,
      loans: loans.length,
      receipts: receipts.length,
      receiptItems: receiptItems.length,
      productAliases: productAliases.length,
      regulars: regulars.length,
      familyMembers: familyMembers.length,
      familyShares: familyShares.length,
      photosSkipped: photosCount,
    },
  }
}

/** Настройки из localStorage: тема, скрытые разделы, провайдер распознавания */
function readPrefs(): BackupPrefs {
  const prefs: BackupPrefs = {}

  try {
    const theme = localStorage.getItem('pt.theme')
    if (theme && /^(system|light|dark)$/.test(theme)) prefs.theme = theme
  } catch {
    // приватный режим — просто пропускаем
  }

  try {
    const palette = localStorage.getItem('pt.palette')
    if (palette && /^(paper|mint|sand|sky|plum)$/.test(palette)) prefs.palette = palette
  } catch {
    /* приватный режим — пропускаем */
  }

  try {
    const currency = localStorage.getItem('pt.currency')
    if (currency && /^[A-Z]{3}$/.test(currency)) prefs.currency = currency
  } catch {
    /* приватный режим — пропускаем */
  }

  try {
    const raw = localStorage.getItem('pt.disabledSections')
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) prefs.disabledSections = parsed.filter((item): item is string => typeof item === 'string')
    }
  } catch {
    /* битое значение игнорируем */
  }

  try {
    const raw = localStorage.getItem('pt.provider')
    if (raw) {
      const parsed = JSON.parse(raw) as Provider
      // publicProvider выбрасывает apiKey: секрет не должен утечь через файл
      if (parsed && typeof parsed.id === 'string' && typeof parsed.baseUrl === 'string') {
        prefs.provider = publicProvider(parsed)
      }
    }
  } catch {
    /* битое значение игнорируем */
  }

  return prefs
}

const PROVIDER_KEY = 'pt.provider'

/** Применяем настройки из бэкапа (только то, что реально сериализуется) */
function writePrefs(prefs: unknown): {
  provider: boolean
  theme: boolean
  currency: boolean
  providerKeyDropped: boolean
} {
  const result = { provider: false, theme: false, currency: false, providerKeyDropped: false }
  if (!isRecord(prefs)) return result

  try {
    if (typeof prefs.currency === 'string' && /^[A-Z]{3}$/.test(prefs.currency)) {
      localStorage.setItem('pt.currency', prefs.currency)
      result.currency = true
    }
  } catch {
    /* приватный режим */
  }

  try {
    if (typeof prefs.theme === 'string' && /^(system|light|dark)$/.test(prefs.theme)) {
      localStorage.setItem('pt.theme', prefs.theme)
      result.theme = true
    }
  } catch {
    /* ignore */
  }

  try {
    if (
      typeof prefs.palette === 'string' &&
      /^(paper|mint|sand|sky|plum)$/.test(prefs.palette)
    ) {
      localStorage.setItem('pt.palette', prefs.palette)
    }
  } catch {
    /* ignore */
  }

  try {
    if (Array.isArray(prefs.disabledSections)) {
      const sections = prefs.disabledSections.filter((item): item is string => typeof item === 'string')
      localStorage.setItem('pt.disabledSections', JSON.stringify(sections))
    }
  } catch {
    /* ignore */
  }

  try {
    const provider = prefs.provider
    if (isRecord(provider) && typeof provider.id === 'string' && typeof provider.baseUrl === 'string') {
      if (typeof provider.apiKey === 'string' && provider.apiKey.length > 0) {
        // Старые бэкапы (до 1.8.0) содержали ключ. Импортировать его не будем:
        // файл мог пройти через чужие руки. Предупреждаем в результате.
        result.providerKeyDropped = true
      }

      // Ключ остаётся локальным: если на устройстве уже подключён провайдер
      // с тем же id — сохраняем его ключ, иначе просим ввести заново.
      const existing = readStoredProvider()
      const keepKey = existing && existing.id === provider.id ? existing.apiKey : ''
      const next: Provider = {
        id: provider.id,
        type: provider.type === 'anthropic' ? 'anthropic' : 'openai',
        baseUrl: provider.baseUrl.replace(/\/+$/, ''),
        apiKey: keepKey,
        model: {
          id: isRecord(provider.model) && typeof provider.model.id === 'string' ? provider.model.id : '',
          contextTokens:
            isRecord(provider.model) && typeof provider.model.contextTokens === 'number'
              ? provider.model.contextTokens
              : 128_000,
          maxInputTokens:
            isRecord(provider.model) && typeof provider.model.maxInputTokens === 'number'
              ? provider.model.maxInputTokens
              : 32_000,
          maxOutputTokens:
            isRecord(provider.model) && typeof provider.model.maxOutputTokens === 'number'
              ? provider.model.maxOutputTokens
              : 4_000,
        },
        createdAt:
          typeof provider.createdAt === 'number' && Number.isFinite(provider.createdAt)
            ? provider.createdAt
            : Date.now(),
      }
      localStorage.setItem(PROVIDER_KEY, JSON.stringify(next))
      result.provider = true
    }
  } catch {
    /* ignore */
  }

  return result
}

/** Провайдер из localStorage как есть (с ключом) — только для внутренних нужд */
function readStoredProvider(): Provider | null {
  try {
    const raw = localStorage.getItem(PROVIDER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Provider
    if (!parsed || typeof parsed.id !== 'string') return null
    return parsed
  } catch {
    return null
  }
}

export function downloadBackup(backup: BackupFile): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const date = new Date().toISOString().slice(0, 10)
  link.href = url
  link.download = `purchase-tracker-${date}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/* ----------------------------- валидация ------------------------------ */

const ENTRY_KINDS = new Set([
  'expense',
  'income',
  'save_in',
  'save_out',
  'loan_out',
  'loan_out_back',
  'loan_in',
  'loan_in_repaid',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isISODate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(fromISODate(value).getTime())

function arrayOf<T>(value: unknown, check: (item: unknown) => item is T): T[] {
  return Array.isArray(value) ? value.filter(check) : []
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asCents(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

function isEntry(value: unknown): value is Entry {
  if (!isRecord(value)) return false
  if (!asString(value.id)) return false
  if (!ENTRY_KINDS.has(String(value.kind))) return false
  if (!asCents(value.amountCents)) return false
  if (!isISODate(value.date)) return false
  return true
}

function normalizeEntry(entry: Entry): Entry {
  const created = typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt)
    ? entry.createdAt
    : fromISODate(entry.date).getTime()
  return {
    ...entry,
    createdAt: created,
    updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : created,
    source: entry.source ?? 'import',
  }
}

function isCategory(value: unknown): value is Category {
  if (!isRecord(value)) return false
  if (!asString(value.id) || !asString(value.name)) return false
  if (value.kind !== 'expense' && value.kind !== 'income') return false
  return typeof value.sort === 'number'
}

function isGroup(value: unknown): value is Group {
  return isRecord(value) && Boolean(asString(value.id)) && Boolean(asString(value.title))
}

function isPot(value: unknown): value is Pot {
  return isRecord(value) && Boolean(asString(value.id)) && Boolean(asString(value.title))
}

function isLoan(value: unknown): value is Loan {
  return (
    isRecord(value) &&
    Boolean(asString(value.id)) &&
    Boolean(asString(value.person)) &&
    (value.direction === 'given' || value.direction === 'taken') &&
    typeof value.principalCents === 'number'
  )
}

function isReceipt(value: unknown): value is Receipt {
  return isRecord(value) && Boolean(asString(value.id)) && Boolean(asString(value.entryId))
}

function isProductAlias(value: unknown): value is ProductAlias {
  return isRecord(value) && Boolean(asString(value.name)) && Boolean(asString(value.categoryId))
}

function isRegular(value: unknown): value is Regular {
  return (
    isRecord(value) &&
    Boolean(asString(value.id)) &&
    Boolean(asString(value.title)) &&
    typeof value.amountCents === 'number' &&
    (value.period === 'week' || value.period === 'month')
  )
}

function isReceiptItem(value: unknown): value is ReceiptItem {
  return isRecord(value) && Boolean(asString(value.id)) && Boolean(asString(value.entryId))
}

function isFamilyMember(value: unknown): value is FamilyMember {
  return isRecord(value) && Boolean(asString(value.id)) && Boolean(asString(value.name))
}

function isFamilyShare(value: unknown): value is FamilyShare {
  return (
    isRecord(value) &&
    Boolean(asString(value.id)) &&
    Boolean(asString(value.entryId)) &&
    Boolean(asString(value.memberId)) &&
    typeof value.amountCents === 'number'
  )
}

export interface BackupPreview {
  version: number
  exportedAt: string
  entries: number
  categories: number
  groups: number
  pots: number
  loans: number
  receipts: number
  regulars: number
  familyMembers: number
  familyShares: number
  /** в файле есть описание провайдера распознавания */
  provider: boolean
}

/**
 * Прочитать бэкап до восстановления: показать пользователю, что именно
 * заменит текущие данные. Только чтение, ничего не меняет.
 */
export async function inspectBackup(file: File): Promise<BackupPreview> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Файл не похож на бэкап: это не JSON.')
  }

  if (!isRecord(parsed) || parsed.app !== 'purchase-tracker' || !isRecord(parsed.tables)) {
    throw new Error('Это бэкап другого приложения или другая версия.')
  }

  const version = typeof parsed.version === 'number' ? parsed.version : 0
  if (version > EXPORT_VERSION) {
    throw new Error('Бэкап сделан более новой версией приложения — обновите приложение.')
  }

  const tables = parsed.tables
  const count = (key: string): number => {
    const value = tables[key]
    return Array.isArray(value) ? value.length : 0
  }
  const prefs = isRecord(parsed.prefs) ? parsed.prefs : {}

  return {
    version,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    entries: count('entries'),
    categories: count('categories'),
    groups: count('groups'),
    pots: count('pots'),
    loans: count('loans'),
    receipts: count('receipts'),
    regulars: count('regulars'),
    familyMembers: count('familyMembers'),
    familyShares: count('familyShares'),
    provider: isRecord(prefs.provider),
  }
}

export interface RestoreResult {
  entries: number
  categories: number
  skipped: number
  productAliases: number
  regulars: number
  providerRestored: boolean
  /** В бэкапе был ключ (старый формат) — он не импортируется, его вводят заново */
  providerKeyDropped: boolean
  themeRestored: boolean
}

/**
 * Восстанавливает бэкап. Возвращает статистику и не оставляет базу пустой:
 * если в файле нет категорий — подставляются встроенные.
 */
export async function restoreBackup(file: File): Promise<RestoreResult> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Файл не похож на бэкап: это не JSON.')
  }

  if (!isRecord(parsed) || parsed.app !== 'purchase-tracker' || !isRecord(parsed.tables)) {
    throw new Error('Это бэкап другого приложения или другая версия.')
  }

  const version = typeof parsed.version === 'number' ? parsed.version : 0
  if (version > EXPORT_VERSION) {
    throw new Error('Бэкап сделан более новой версией приложения — обновите приложение.')
  }

  const tables = parsed.tables
  const rawEntries = Array.isArray(tables.entries) ? tables.entries : []
  const entries = arrayOf(tables.entries, isEntry).map(normalizeEntry)
  const skipped = rawEntries.length - entries.length

  let categories = arrayOf(tables.categories, isCategory).map<Category>((c) => {
    const migrated = migrateIcon(c as Category & { emoji?: string }, 'tag')
    return {
      ...migrated,
      archived: c.archived === 1 ? 1 : 0,
      icon: typeof migrated.icon === 'string' && migrated.icon.length > 0 ? migrated.icon : 'tag',
      color: typeof c.color === 'string' ? c.color : '#777f78',
    }
  })
  if (categories.length === 0) categories = seedCategories()

  const groups = arrayOf(tables.groups, isGroup).map((group) => migrateIcon(group as Group & { emoji?: string }, 'receipt') as Group)
  const pots = arrayOf(tables.pots, isPot).map((pot) => migrateIcon(pot as Pot & { emoji?: string }, 'target') as Pot)
  const loans = arrayOf(tables.loans, isLoan)
  const receipts = arrayOf(tables.receipts, isReceipt)
  const receiptItems = arrayOf(tables.receiptItems, isReceiptItem)
  // Алиасы товаров: name — ключ таблицы, categoryId обязателен
  const productAliases = arrayOf(tables.productAliases, isProductAlias)
  const regulars = arrayOf(tables.regulars, isRegular)
  const familyMembers = arrayOf(tables.familyMembers, isFamilyMember)
  const familyShares = arrayOf(tables.familyShares, isFamilyShare)

  const prefs = writePrefs(isRecord(parsed) ? (parsed as { prefs?: unknown }).prefs : undefined)

  await db.transaction(
    'rw',
    [
      db.entries,
      db.categories,
      db.groups,
      db.pots,
      db.loans,
      db.receipts,
      db.receiptItems,
      db.productAliases,
      db.regulars,
      db.familyMembers,
      db.familyShares,
      // Фото и кэш ответов модели не входят в бэкап: старые копии стали бы
      // осиротевшими бинарниками и кэшем для уже не существующих чеков
      db.photos,
      db.aiCache,
      // Миниатюры могли относиться к другим фото — после восстановления кэш чист
      db.thumbnails,
    ],
    async () => {
      await Promise.all([
        db.entries.clear(),
        db.categories.clear(),
        db.groups.clear(),
        db.pots.clear(),
        db.loans.clear(),
        db.receipts.clear(),
        db.receiptItems.clear(),
        db.productAliases.clear(),
        db.regulars.clear(),
        db.familyMembers.clear(),
        db.familyShares.clear(),
        db.photos.clear(),
        db.aiCache.clear(),
        db.thumbnails.clear(),
      ])
      await Promise.all([
        db.entries.bulkPut(entries),
        db.categories.bulkPut(categories),
        db.groups.bulkPut(groups),
        db.pots.bulkPut(pots),
        db.loans.bulkPut(loans),
        db.receipts.bulkPut(receipts),
        db.receiptItems.bulkPut(receiptItems),
        db.productAliases.bulkPut(productAliases),
        db.regulars.bulkPut(regulars),
        db.familyMembers.bulkPut(familyMembers),
        db.familyShares.bulkPut(familyShares),
      ])
    },
  )

  return {
    entries: entries.length,
    categories: categories.length,
    skipped,
    productAliases: productAliases.length,
    regulars: regulars.length,
    providerRestored: prefs.provider,
    providerKeyDropped: prefs.providerKeyDropped,
    themeRestored: prefs.theme,
  }
}

/** Подпись для подтверждения: что именно сейчас лежит в базе */
export async function describeCurrentData(): Promise<string> {
  const [entries, groups, pots, loans] = await Promise.all([
    db.entries.count(),
    db.groups.count(),
    db.pots.count(),
    db.loans.count(),
  ])
  const parts: string[] = [`${entries} записей`]
  if (groups) parts.push(`${groups} групп`)
  if (pots) parts.push(`${pots} копилок`)
  if (loans) parts.push(`${loans} долгов`)
  return parts.join(', ')
}

export { todayISO }
