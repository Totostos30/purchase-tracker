import { describe, expect, it } from 'vitest'
import { imageSizeFromHeader } from '@/features/receipts/preview'

describe('размер из заголовка картинки', () => {
  it('читает JPEG (SOF0) без декодирования', () => {
    // FFD8 + SOF0: length 17, precision 8, height 2880, width 2880
    const bytes = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xc0, 0x00, 0x11, 0x08, 0x0b, 0x40, 0x0b, 0x40, 0x03,
      0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    ])
    expect(imageSizeFromHeader(bytes)).toEqual({ width: 2880, height: 2880 })
  })

  it('читает PNG (IHDR)', () => {
    const bytes = new Uint8Array(33)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
    bytes.set([0x00, 0x00, 0x00, 0x0d], 8)
    bytes.set([0x49, 0x48, 0x44, 0x52], 12)
    new DataView(bytes.buffer).setUint32(16, 640)
    new DataView(bytes.buffer).setUint32(20, 480)
    expect(imageSizeFromHeader(bytes)).toEqual({ width: 640, height: 480 })
  })

  it('читает WebP (VP8X)', () => {
    const bytes = new Uint8Array(30)
    bytes.set([0x52, 0x49, 0x46, 0x46], 0)
    bytes.set([0x57, 0x45, 0x42, 0x50], 8)
    bytes.set([0x56, 0x50, 0x38, 0x58], 12) // VP8X
    bytes.set([0x00, 0x00, 0x00, 0x0a], 16)
    bytes[20] = 0x00 // flags
    // width-1 = 799, height-1 = 599
    bytes.set([0x1f, 0x03, 0x00], 24)
    bytes.set([0x57, 0x02, 0x00], 27)
    expect(imageSizeFromHeader(bytes)).toEqual({ width: 800, height: 600 })
  })

  it('не падает на неизвестном формате', () => {
    expect(imageSizeFromHeader(new Uint8Array([0, 1, 2, 3]))).toBeNull()
    expect(imageSizeFromHeader(new Uint8Array(0))).toBeNull()
  })
})
