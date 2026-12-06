import Dexie, { type Table } from 'dexie'
import { DB_NAME, SCHEMA_V1 } from '@/db/schema'
import { seedCategories } from '@/db/seed'
import type {
  Category,
  Entry,
  Group,
  Loan,
  Photo,
  Pot,
  ProductAlias,
  Receipt,
  ReceiptItem,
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

  constructor(name = DB_NAME) {
    super(name)
    this.version(1).stores(SCHEMA_V1)
    // Первый запуск: категории должны быть сразу, иначе первая покупка «немая»
    this.on('populate', (tx) => {
      tx.table<Category>('categories').bulkAdd(seedCategories())
    })
  }
}

export const db = new PurchaseDB()
