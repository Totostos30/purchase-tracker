import Dexie, { type Table } from 'dexie'
import { DB_NAME, SCHEMA_V1 } from '@/db/schema'
import { migrateIcon } from '@/db/migrate'
import { seedCategories } from '@/db/seed'
import type {
  AiCacheRow,
  Category,
  Entry,
  Group,
  Loan,
  Photo,
  Pot,
  ProductAlias,
  Receipt,
  ReceiptItem,
  Regular,
  SettingRow,
  Thumbnail,
  FamilyMember,
  FamilyShare,
} from '@/db/types'

export class PurchaseDB extends Dexie {
  entries!: Table<Entry, string>
  categories!: Table<Category, string>
  groups!: Table<Group, string>
  pots!: Table<Pot, string>
  loans!: Table<Loan, string>
  familyMembers!: Table<FamilyMember, string>
  familyShares!: Table<FamilyShare, string>
  receipts!: Table<Receipt, string>
  receiptItems!: Table<ReceiptItem, string>
  productAliases!: Table<ProductAlias, string>
  photos!: Table<Photo, string>
  settings!: Table<SettingRow, string>
  regulars!: Table<Regular, string>
  aiCache!: Table<AiCacheRow, string>
  /** миниатюры фото из папки чеков */
  thumbnails!: Table<Thumbnail, string>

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

    // v3: регулярные расходы и кэш распознавания чеков.
    // Четвёртой версии нет: кэш ФНС (fn, i, fp) удалён вместе с QR-разделом,
    // а version(4) была копией v3 и только увеличивала номер схемы.
    this.version(3).stores({
      ...SCHEMA_V1,
      regulars: 'id, active, createdAt',
      aiCache: 'hash, createdAt',
    })

    // v4: миниатюры фото чеков. Кэш переживает перезапуск, поэтому превью
    // в «Из папки» не пересобираются из оригиналов при каждом открытии.
    this.version(4).stores({
      ...SCHEMA_V1,
      regulars: 'id, active, createdAt',
      aiCache: 'hash, createdAt',
      thumbnails: 'key, name, createdAt',
    })

    // v5: семья и доли. Члены семьи — справочник, доли — привязка покупки
    // к человеку, семейный долг — запись в loans с memberId/source='family'.
    this.version(5).stores({
      ...SCHEMA_V1,
      regulars: 'id, active, createdAt',
      aiCache: 'hash, createdAt',
      thumbnails: 'key, name, createdAt',
      familyMembers: 'id, archived, sort',
      familyShares: 'id, entryId, memberId, loanId, createdAt',
      loans: 'id, dueDate, status, direction, memberId',
    })
  }
}

export const db = new PurchaseDB()
