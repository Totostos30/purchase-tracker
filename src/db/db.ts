import Dexie, { type Table } from 'dexie'
import { DB_NAME, SCHEMA_V1 } from '@/db/schema'
import { migrateIcon } from '@/db/migrate'
import { seedCategories } from '@/db/seed'
import type {
  AiCacheRow,
  Category,
  Entry,
  FnsCacheRow,
  Group,
  Loan,
  Photo,
  Pot,
  ProductAlias,
  Receipt,
  ReceiptItem,
  Regular,
  SettingRow,
} from '@/db/types'

export class PurchaseDB extends Dexie {
  entries!: Table<Entry, string>
  categories!: Table<Category, string>
  groups!: Table<Group, string>
  pots!: Table<Pot, string>
  loans!: Table<Loan, string>
  receipts!: Table<Receipt, string>
  receiptItems!: Table<ReceiptItem, string>
  productAliases!: Table<ProductAlias, string>
  photos!: Table<Photo, string>
  settings!: Table<SettingRow, string>
  regulars!: Table<Regular, string>
  aiCache!: Table<AiCacheRow, string>
  fnsCache!: Table<FnsCacheRow, string>

  constructor(name = DB_NAME) {
    super(name)
    this.version(1).stores(SCHEMA_V1)
    // Первый запуск: категории должны быть сразу, иначе первая покупка «немая»
    this.on('populate', (tx) => {
      tx.table<Category>('categories').bulkAdd(seedCategories())
    })

    // v2: эмодзи заменены на иконки Lucide (категории, копилки, группы)
    this.version(2)
      .stores(SCHEMA_V1)
      .upgrade(async (tx) => {
        const migrateTable = async (table: string, fallback: string) => {
          await tx
            .table<{ icon?: string; emoji?: string }>(table)
            .toCollection()
            .modify((row) => {
              row.icon = migrateIcon(row, fallback).icon
              delete row.emoji
            })
        }
        await migrateTable('categories', 'tag')
        await migrateTable('pots', 'target')
        await migrateTable('groups', 'receipt')
      })

    // v3: регулярные расходы и кэш распознавания чеков
    this.version(3).stores({
      ...SCHEMA_V1,
      regulars: 'id, active, createdAt',
      aiCache: 'hash, createdAt',
    })

    // v4: кэш чеков ФНС по ключу (fn, i, fp)
    this.version(4).stores({
      ...SCHEMA_V1,
      regulars: 'id, active, createdAt',
      aiCache: 'hash, createdAt',
      fnsCache: 'key, createdAt',
    })
  }
}

export const db = new PurchaseDB()
