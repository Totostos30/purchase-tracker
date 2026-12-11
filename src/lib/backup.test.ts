import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db, PurchaseDB } from '@/db/db'
import { buildBackup, inspectBackup, restoreBackup, EXPORT_VERSION } from '@/lib/backup'
import type { Category, Entry, Group, Loan, Pot, ProductAlias, Receipt, ReceiptItem } from '@/db/types'

/** Хранилище в памяти для localStorage (в node его нет) */
class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  get length(): number {
    return this.data.size
  }
  clear(): void {
    this.data.clear()
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null
  }
  removeItem(key: string): void {
    this.data.delete(key)
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

const entry = (id: string, overrides: Partial<Entry> = {}): Entry =>
  ({
    id,
    kind: 'expense',
    amountCents: 12_345,
    date: '2026-12-01',
    createdAt: 1_800_000_000_000,
    updatedAt: 1_800_000_000_000,
    source: 'manual',
    ...overrides,
  }) as Entry

const category = (id: string): Category => ({
  id,
  name: 'Продукты',
  kind: 'expense',
  icon: 'cart',
  color: '#2f7d5a',
  sort: 1,
  archived: 0,
})

const alias = (name: string, categoryId: string): ProductAlias => ({ name, categoryId, hits: 1, updatedAt: 1 })
const group = (id: string): Group => ({ id, title: 'Закупка', icon: 'receipt', color: '#777f78', createdAt: 1, updatedAt: 1 })
const pot = (id: string): Pot => ({ id, title: 'Велосипед', icon: 'target', color: '#2f7d5a', targetCents: 2_500_000, sort: 1, archived: 0, createdAt: 1, updatedAt: 1 })
const loan = (id: string): Loan =>
  ({ id, person: 'Аня', direction: 'given', principalCents: 50_000, dueDate: '2026-12-20', status: 'open', createdAt: 1 }) as Loan
const receipt = (id: string, entryId: string): Receipt =>
  ({ id, entryId, totalCents: 12_345, createdAt: 1 }) as Receipt
const receiptItem = (id: string, entryId: string): ReceiptItem =>
  ({ id, entryId, name: 'Молоко', qty: 1, sumCents: 8999 }) as ReceiptItem

const familyMember = (id: string, name: string) => ({
  id,
  name,
  archived: 0 as const,
  sort: 1,
  createdAt: 1,
  updatedAt: 1,
})
const familyShare = (id: string, entryId: string, memberId: string, loanId: string) => ({
  id,
  entryId,
  memberId,
  loanId,
  amountCents: 25_000,
  createdAt: 1,
})

async function fillAll() {
  await db.entries.bulkPut([entry('e1'), entry('e2', { kind: 'income', amountCents: 500_000 })])
  await db.categories.bulkPut([category('c1'), category('c2')])
  await db.groups.put(group('g1'))
  await db.pots.put(pot('p1'))
  await db.loans.put(loan('l1'))
  await db.receipts.put(receipt('r1', 'e1'))
  await db.receiptItems.put(receiptItem('i1', 'e1'))
  await db.productAliases.bulkPut([alias('МОЛОКО', 'c1'), alias('ХЛЕБ', 'c2')])
  await db.familyMembers.put(familyMember('fm1', 'Аня'))
  await db.familyShares.put(familyShare('fs1', 'e1', 'fm1', 'l1'))
}

async function clearAll() {
  await Promise.all([
    db.entries.clear(),
    db.categories.clear(),
    db.groups.clear(),
    db.pots.clear(),
    db.loans.clear(),
    db.receipts.clear(),
    db.receiptItems.clear(),
    db.productAliases.clear(),
    db.photos.clear(),
    db.familyMembers.clear(),
    db.familyShares.clear(),
  ])
}

function makeFile(content: string, name = 'backup.json'): File {
  return new File([content], name, { type: 'application/json' })
}

describe('экспорт и импорт данных', () => {
  beforeEach(async () => {
    Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })
    await clearAll()
  })

  it('в бэкап попадают все таблицы и настройки', async () => {
    await fillAll()
    await db.photos.put({ id: 'ph1', blob: new Blob(['x']), width: 10, height: 10, createdAt: 1 })
    localStorage.setItem('pt.theme', 'dark')
    localStorage.setItem('pt.palette', 'sky')
    localStorage.setItem('pt.disabledSections', JSON.stringify(['stats']))
    localStorage.setItem(
      'pt.provider',
      JSON.stringify({ id: 'anymodel', type: 'openai', baseUrl: 'https://x/v1', apiKey: 'sk-1', model: { id: 'm', contextTokens: 1, maxInputTokens: 1, maxOutputTokens: 1 }, createdAt: 1 }),
    )

    const backup = await buildBackup()

    expect(backup.version).toBe(EXPORT_VERSION)
    expect(backup.tables.entries).toHaveLength(2)
    expect(backup.tables.categories).toHaveLength(2)
    expect(backup.tables.groups).toHaveLength(1)
    expect(backup.tables.pots).toHaveLength(1)
    expect(backup.tables.loans).toHaveLength(1)
    expect(backup.tables.receipts).toHaveLength(1)
    expect(backup.tables.receiptItems).toHaveLength(1)
    expect(backup.tables.productAliases).toHaveLength(2)
    expect(backup.tables.familyMembers).toHaveLength(1)
    expect(backup.tables.familyShares).toHaveLength(1)
    expect(backup.stats.familyMembers).toBe(1)
    expect(backup.prefs.theme).toBe('dark')
    expect(backup.prefs.palette).toBe('sky')
    expect(backup.prefs.disabledSections).toEqual(['stats'])
    // Ключ ИИ в бэкап не попадает — только описание провайдера
    expect(backup.prefs.provider?.id).toBe('anymodel')
    expect(backup.prefs.provider?.hasKey).toBe(true)
    expect(JSON.stringify(backup)).not.toContain('sk-1')
    // фото не входят, но их количество видно
    expect(backup.stats.photosSkipped).toBe(1)
  })

  it('экспорт → очистка → импорт возвращает всё', async () => {
    await fillAll()
    localStorage.setItem('pt.theme', 'dark')
    localStorage.setItem('pt.palette', 'plum')
    const backup = await buildBackup()

    await clearAll()
    localStorage.clear()
    expect(await db.entries.count()).toBe(0)

    const file = makeFile(JSON.stringify(backup))
    const result = await restoreBackup(file)

    expect(result.entries).toBe(2)
    expect(result.productAliases).toBe(2)
    expect(result.themeRestored).toBe(true)
    expect(await db.entries.count()).toBe(2)
    expect(await db.categories.count()).toBe(2)
    expect(await db.groups.count()).toBe(1)
    expect(await db.pots.count()).toBe(1)
    expect(await db.loans.count()).toBe(1)
    expect(await db.receipts.count()).toBe(1)
    expect(await db.receiptItems.count()).toBe(1)
    expect((await db.productAliases.get('МОЛОКО'))?.categoryId).toBe('c1')
    expect(await db.familyMembers.count()).toBe(1)
    expect((await db.familyMembers.get('fm1'))?.name).toBe('Аня')
    expect(await db.familyShares.count()).toBe(1)
    expect(localStorage.getItem('pt.theme')).toBe('dark')
    expect(localStorage.getItem('pt.palette')).toBe('plum')
  })

  it('провайдер переезжает вместе с бэкапом, а ключ — нет', async () => {
    localStorage.setItem(
      'pt.provider',
      JSON.stringify({ id: 'p', type: 'anthropic', baseUrl: 'https://a/v1', apiKey: 'sk-a', model: { id: 'cl', contextTokens: 2, maxInputTokens: 3, maxOutputTokens: 4 }, createdAt: 5 }),
    )
    const backup = await buildBackup()

    localStorage.clear()
    const result = await restoreBackup(makeFile(JSON.stringify(backup)))

    expect(result.providerRestored).toBe(true)
    expect(result.providerKeyDropped).toBe(false)
    const restored = JSON.parse(localStorage.getItem('pt.provider') ?? '{}')
    expect(restored.id).toBe('p')
    expect(restored.type).toBe('anthropic')
    expect(restored.model.id).toBe('cl')
    // Секрет остаётся на устройстве: в файле его нет, импорт его не выдумывает
    expect(restored.apiKey).toBe('')
  })

  it('старый бэкап с ключом импортируется, но ключ отбрасывается', async () => {
    const legacy = {
      app: 'purchase-tracker',
      version: 2,
      exportedAt: '2026-12-01T00:00:00.000Z',
      tables: { entries: [], categories: [category('c1')] },
      prefs: {
        provider: {
          id: 'anymodel',
          type: 'openai',
          baseUrl: 'https://x/v1',
          apiKey: 'sk-старый',
          model: { id: 'm', contextTokens: 1, maxInputTokens: 1, maxOutputTokens: 1 },
          createdAt: 1,
        },
      },
    }

    const result = await restoreBackup(makeFile(JSON.stringify(legacy)))

    expect(result.providerRestored).toBe(true)
    expect(result.providerKeyDropped).toBe(true)
    const restored = JSON.parse(localStorage.getItem('pt.provider') ?? '{}')
    expect(restored.id).toBe('anymodel')
    expect(restored.apiKey).toBe('')
  })

  it('ключ на устройстве остаётся, если импортируют того же провайдера', async () => {
    localStorage.setItem(
      'pt.provider',
      JSON.stringify({ id: 'p', type: 'openai', baseUrl: 'https://a/v1', apiKey: 'sk-локальный', model: { id: 'm', contextTokens: 1, maxInputTokens: 1, maxOutputTokens: 1 }, createdAt: 5 }),
    )
    const legacy = {
      app: 'purchase-tracker',
      version: 2,
      tables: { entries: [], categories: [category('c1')] },
      prefs: {
        provider: { id: 'p', type: 'openai', baseUrl: 'https://a/v1', model: { id: 'm2', contextTokens: 2, maxInputTokens: 2, maxOutputTokens: 2 } },
      },
    }

    await restoreBackup(makeFile(JSON.stringify(legacy)))
    const restored = JSON.parse(localStorage.getItem('pt.provider') ?? '{}')
    expect(restored.apiKey).toBe('sk-локальный')
    expect(restored.model.id).toBe('m2')
  })

  it('бэкап из будущей версии приложения не применяется', async () => {
    const future = { app: 'purchase-tracker', version: EXPORT_VERSION + 1, tables: { entries: [] } }
    await expect(restoreBackup(makeFile(JSON.stringify(future)))).rejects.toThrow(/более новой версией/i)
  })

  it('чужой JSON не считается бэкапом', async () => {
    await expect(restoreBackup(makeFile('{"app":"other","tables":{}}'))).rejects.toThrow(/другого приложения/i)
    await expect(restoreBackup(makeFile('не json'))).rejects.toThrow(/не JSON/i)
  })

  it('пустые таблицы не оставляют базу без данных', async () => {
    const empty = {
      app: 'purchase-tracker',
      version: EXPORT_VERSION,
      tables: { entries: [], categories: [], groups: [], pots: [], loans: [], receipts: [], receiptItems: [] },
    }
    const result = await restoreBackup(makeFile(JSON.stringify(empty)))
    expect(result.entries).toBe(0)
    expect(result.categories).toBeGreaterThan(0)
    expect(await db.categories.count()).toBe(result.categories)
    expect(await db.entries.count()).toBe(0)
  })

  it('записи с нулевой или дробной суммой отбрасываются', async () => {
    const broken = {
      app: 'purchase-tracker',
      version: EXPORT_VERSION,
      tables: {
        entries: [
          entry('ok'),
          entry('zero', { amountCents: 0 }),
          entry('float', { amountCents: 12.5 }),
          entry('no-date', { date: '' }),
        ],
        categories: [],
      },
    }
    const result = await restoreBackup(makeFile(JSON.stringify(broken)))
    expect(result.entries).toBe(1)
    expect(result.skipped).toBe(3)
  })

  it('старый бэкап версии 1 тоже импортируется', async () => {
    const legacy = {
      app: 'purchase-tracker',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      tables: {
        entries: [entry('old-1')],
        categories: [category('c1')],
        groups: [],
        pots: [],
        loans: [],
        receipts: [],
        receiptItems: [],
      },
    }

    const result = await restoreBackup(makeFile(JSON.stringify(legacy)))
    expect(result.entries).toBe(1)
    expect(result.productAliases).toBe(0)
    expect(await db.entries.count()).toBe(1)
  })

  it('битые записи отбрасываются, а база не остаётся пустой', async () => {
    const broken = {
      app: 'purchase-tracker',
      version: 2,
      tables: { entries: [{ id: 'x' }, entry('ok-1')], categories: [], productAliases: [{ name: 'x' }] },
    }

    const result = await restoreBackup(makeFile(JSON.stringify(broken)))
    expect(result.entries).toBe(1)
    expect(result.skipped).toBe(1)
    expect(result.categories).toBeGreaterThan(0) // подставились встроенные
    expect(result.productAliases).toBe(0)
  })

  it('данные переживают переоткрытие базы (новая сессия)', async () => {
    await fillAll()

    // Имитация закрытия приложения: новое подключение к той же базе
    const reopened = new PurchaseDB()
    await reopened.open()
    expect(await reopened.entries.count()).toBe(2)
    expect(await reopened.productAliases.count()).toBe(2)
    reopened.close()
  })
})

describe('чтение бэкапа до импорта', () => {
  beforeEach(async () => {
    Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })
    await clearAll()
  })

  it('показывает, что лежит в файле, и ничего не меняет', async () => {
    await fillAll()
    localStorage.setItem(
      'pt.provider',
      JSON.stringify({ id: 'p', type: 'openai', baseUrl: 'https://a/v1', apiKey: 'sk-x', model: { id: 'm', contextTokens: 1, maxInputTokens: 1, maxOutputTokens: 1 }, createdAt: 1 }),
    )
    const backup = await buildBackup()
    await clearAll()

    const preview = await inspectBackup(makeFile(JSON.stringify(backup)))
    expect(preview.entries).toBe(2)
    expect(preview.categories).toBe(2)
    expect(preview.groups).toBe(1)
    expect(preview.pots).toBe(1)
    expect(preview.loans).toBe(1)
    expect(preview.provider).toBe(true)
    expect(preview.version).toBe(EXPORT_VERSION)
    // только чтение: база осталась пустой
    expect(await db.entries.count()).toBe(0)
  })

  it('чужой файл и бэкап из будущего не проходят', async () => {
    await expect(inspectBackup(makeFile('{"app":"other","tables":{}}'))).rejects.toThrow(
      /другого приложения/i,
    )
    await expect(
      inspectBackup(
        makeFile(JSON.stringify({ app: 'purchase-tracker', version: EXPORT_VERSION + 1, tables: {} })),
      ),
    ).rejects.toThrow(/более новой версией/i)
    await expect(inspectBackup(makeFile('не json'))).rejects.toThrow(/не JSON/i)
  })

  it('импорт чистит фото и кэш, которых нет в бэкапе', async () => {
    await fillAll()
    await db.photos.put({ id: 'ph1', blob: new Blob(['x']), width: 1, height: 1, createdAt: 1 })
    await db.aiCache.put({ hash: 'h1', payload: '{}', createdAt: 1 })
    const backup = await buildBackup()

    await restoreBackup(makeFile(JSON.stringify(backup)))

    expect(await db.photos.count()).toBe(0)
    expect(await db.aiCache.count()).toBe(0)
  })
})
