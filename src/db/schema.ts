/**
 * Схема Dexie. Опции — только явные индексы: на телефоне это заметно быстрее.
 * Версию схемы поднимаем при изменении структуры; миграции живут здесь же.
 */
export const SCHEMA_V1 = {
  entries: 'id, date, kind, categoryId, groupId, potId, loanId, createdAt, [kind+date]',
  categories: 'id, kind, sort, archived',
  groups: 'id, createdAt',
  pots: 'id, sort, archived',
  loans: 'id, dueDate, status, direction',
  receipts: 'id, entryId, createdAt',
  receiptItems: 'id, entryId',
  productAliases: 'name, categoryId',
  photos: 'id, createdAt',
  settings: 'key',
  regulars: 'id, active, createdAt',
  aiCache: 'hash, createdAt',
  fnsCache: 'key, createdAt',
} as const

export const DB_NAME = 'purchase-tracker'
