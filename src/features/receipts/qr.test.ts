import { describe, expect, it } from 'vitest'
import { describeQrReceipt, parseFnsQr, parseQrDate } from '@/features/receipts/qr'

const QR =
  't=20260115T1430&s=1250.00&fn=9999078900012345&i=12345&fp=1234567890&n=1'

describe('QR-код чека ФНС', () => {
  it('разбирает строку из QR', () => {
    const receipt = parseFnsQr(QR)
    expect(receipt).not.toBeNull()
    expect(receipt?.date).toBe('2026-01-15')
    expect(receipt?.sumCents).toBe(125000)
    expect(receipt?.fn).toBe('9999078900012345')
    expect(receipt?.fd).toBe('12345')
    expect(receipt?.fp).toBe('1234567890')
    expect(receipt?.operation).toBe(1)
    expect(receipt?.key).toBe('9999078900012345-12345-1234567890')
  })

  it('понимает запятую в сумме и лишние параметры', () => {
    const receipt = parseFnsQr('t=20251231T2359&s=99,90&fn=1234567890123456&i=7&fp=42&n=1&extra=yes')
    expect(receipt?.sumCents).toBe(9990)
    expect(receipt?.date).toBe('2025-12-31')
  })

  it('отбрасывает битые QR', () => {
    expect(parseFnsQr('')).toBeNull()
    expect(parseFnsQr('https://example.com')).toBeNull()
    // неверная длина ФН
    expect(parseFnsQr('t=20260115T1430&s=10&fn=123&i=1&fp=1&n=1')).toBeNull()
    // нет фискального признака
    expect(parseFnsQr('t=20260115T1430&s=10&fn=1234567890123456&i=1&n=1')).toBeNull()
    // отрицательная сумма
    expect(parseFnsQr('t=20260115T1430&s=-5&fn=1234567890123456&i=1&fp=1&n=1')).toBeNull()
  })

  it('разбирает дату и время', () => {
    expect(parseQrDate('20260115T1430')).toBe('2026-01-15')
    expect(parseQrDate('20261315T1430')).toBeNull()
    expect(parseQrDate('плохо')).toBeNull()
  })

  it('подписывает чек человеческим текстом', () => {
    const receipt = parseFnsQr(QR)!
    expect(describeQrReceipt(receipt)).toBe('Чек ФНС · 1 250,00 ₽')
  })
})
