import { create } from 'zustand'
import type { ParsedReceipt } from '@/features/receipts/parse'

export interface ReceiptDraft {
  photo: Blob
  parsed: ParsedReceipt
  source: 'qr' | 'ocr' | 'manual'
}

interface ReceiptState {
  /** открыт экран сканирования */
  scanOpen: boolean
  /** черновик распознанного чека */
  draft: ReceiptDraft | null
  /** открыт экран проверки (черновик может быть свёрнут для «вернуться за 10 секунд») */
  reviewOpen: boolean
  openScan: () => void
  closeScan: () => void
  setDraft: (draft: ReceiptDraft | null) => void
  /** свернуть проверку, не теряя черновик */
  closeReview: () => void
  /** открыть проверку снова */
  openReview: () => void
  reset: () => void
}

export const useReceiptStore = create<ReceiptState>((set, get) => ({
  scanOpen: false,
  draft: null,
  reviewOpen: false,
  openScan: () => set({ scanOpen: true }),
  closeScan: () => set({ scanOpen: false }),
  setDraft: (draft) => set({ draft, scanOpen: false, reviewOpen: draft !== null }),
  closeReview: () => set({ reviewOpen: false }),
  openReview: () => {
    if (get().draft) set({ reviewOpen: true })
  },
  reset: () => set({ draft: null, scanOpen: false, reviewOpen: false }),
}))

export const receiptFlow = {
  open: () => useReceiptStore.getState().openScan(),
  setDraft: (draft: ReceiptDraft) => useReceiptStore.getState().setDraft(draft),
  openReview: () => useReceiptStore.getState().openReview(),
  closeReview: () => useReceiptStore.getState().closeReview(),
  reset: () => useReceiptStore.getState().reset(),
}
