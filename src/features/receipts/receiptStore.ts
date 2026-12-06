import { create } from 'zustand'
import type { Fiscal } from '@/features/receipts/qr'
import type { ParsedReceipt } from '@/features/receipts/parse'

export interface ReceiptDraft {
  photo: Blob
  parsed: ParsedReceipt
  fiscal?: Fiscal
  source: 'qr' | 'ocr' | 'manual'
  /** где распознали текст: в облаке или локально (Tesseract) */
  engine?: 'cloud' | 'local'
}

interface ReceiptState {
  /** открыт экран сканирования */
  scanOpen: boolean
  /** черновик распознанного чека: если он есть — открыт экран проверки */
  draft: ReceiptDraft | null
  openScan: () => void
  closeScan: () => void
  setDraft: (draft: ReceiptDraft | null) => void
  reset: () => void
}

export const useReceiptStore = create<ReceiptState>((set) => ({
  scanOpen: false,
  draft: null,
  openScan: () => set({ scanOpen: true }),
  closeScan: () => set({ scanOpen: false }),
  setDraft: (draft) => set({ draft, scanOpen: false }),
  reset: () => set({ draft: null, scanOpen: false }),
}))

export const receiptFlow = {
  open: () => useReceiptStore.getState().openScan(),
  setDraft: (draft: ReceiptDraft) => useReceiptStore.getState().setDraft(draft),
  reset: () => useReceiptStore.getState().reset(),
}
