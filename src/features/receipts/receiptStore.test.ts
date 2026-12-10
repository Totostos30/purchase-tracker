import { beforeEach, describe, expect, it } from 'vitest'
import { receiptFlow, useReceiptStore } from '@/features/receipts/receiptStore'

const draft = {
  photo: new Blob(['x']),
  parsed: { totalCents: 100, date: '2026-12-10', items: [], warnings: [], rawText: '' },
  source: 'ocr' as const,
}

describe('черновик проверки чека', () => {
  beforeEach(() => {
    useReceiptStore.setState({ scanOpen: false, draft: null, reviewOpen: false })
  })

  it('после распознавания открывает проверку', () => {
    receiptFlow.setDraft(draft)
    const state = useReceiptStore.getState()
    expect(state.draft).not.toBeNull()
    expect(state.reviewOpen).toBe(true)
    expect(state.scanOpen).toBe(false)
  })

  it('свёрнутая проверка не теряет черновик и открывается снова', () => {
    receiptFlow.setDraft(draft)
    receiptFlow.closeReview()
    expect(useReceiptStore.getState().reviewOpen).toBe(false)
    expect(useReceiptStore.getState().draft).not.toBeNull()

    receiptFlow.openReview()
    expect(useReceiptStore.getState().reviewOpen).toBe(true)
  })

  it('сброс выбрасывает черновик окончательно', () => {
    receiptFlow.setDraft(draft)
    receiptFlow.reset()
    const state = useReceiptStore.getState()
    expect(state.draft).toBeNull()
    expect(state.reviewOpen).toBe(false)
  })
})
