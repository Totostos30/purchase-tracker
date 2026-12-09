import type { Entry } from '@/db/types'

/**
 * Черновик покупки для формы: обычно пустой, но его может заполнить QR-код
 * (сумма, дата, название) — так чек из ФНС превращается в покупку в пару тапов.
 */
export interface EditorDraft {
  amountCents?: number
  date?: string
  title?: string
  note?: string
}

export interface EditorPrefill extends EditorDraft {
  /** Служебная запись: фискальные данные чека из QR */
  receiptNote?: string
}

export type { Entry }
