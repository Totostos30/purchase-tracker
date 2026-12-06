import { db } from '@/db/db'
import type { Category, Entry, Group, Loan, Pot, Receipt, ReceiptItem } from '@/db/types'

/**
 * Бэкап без сервера: один JSON-файл со всеми таблицами, кроме фото чеков
 * (они тяжёлые и легко восстанавливаются из чека заново).
 */

export const EXPORT_VERSION = 1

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
  }
}

export async function buildBackup(): Promise<BackupFile> {
  const [entries, categories, groups, pots, loans, receipts, receiptItems] = await Promise.all([
    db.entries.toArray(),
    db.categories.toArray(),
    db.groups.toArray(),
    db.pots.toArray(),
    db.loans.toArray(),
    db.receipts.toArray(),
    db.receiptItems.toArray(),
  ])

  return {
    app: 'purchase-tracker',
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    tables: { entries, categories, groups, pots, loans, receipts, receiptItems },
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

export async function restoreBackup(file: File): Promise<{ entries: number }> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Файл не похож на бэкап: это не JSON.')
  }

  const backup = parsed as Partial<BackupFile>
  if (backup.app !== 'purchase-tracker' || !backup.tables) {
    throw new Error('Это бэкап другого приложения или другая версия.')
  }

  const { tables } = backup
  await db.transaction(
    'rw',
    [db.entries, db.categories, db.groups, db.pots, db.loans, db.receipts, db.receiptItems],
    async () => {
      await Promise.all([
        db.entries.clear(),
        db.categories.clear(),
        db.groups.clear(),
        db.pots.clear(),
        db.loans.clear(),
        db.receipts.clear(),
        db.receiptItems.clear(),
      ])
      await Promise.all([
        db.entries.bulkPut(tables.entries ?? []),
        db.categories.bulkPut(tables.categories ?? []),
        db.groups.bulkPut(tables.groups ?? []),
        db.pots.bulkPut(tables.pots ?? []),
        db.loans.bulkPut(tables.loans ?? []),
        db.receipts.bulkPut(tables.receipts ?? []),
        db.receiptItems.bulkPut(tables.receiptItems ?? []),
      ])
    },
  )

  return { entries: tables.entries?.length ?? 0 }
}
