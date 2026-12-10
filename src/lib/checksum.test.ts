import { describe, expect, it } from 'vitest'
import { base64ToBytes, checksumMatches, normalizeChecksum, sha256Hex } from '@/lib/checksum'

const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

describe('контрольная сумма APK', () => {
  it('считает SHA-256 строки', async () => {
    const bytes = new TextEncoder().encode('abc')
    expect(await sha256Hex(bytes)).toBe(ABC_SHA256)
    expect(await sha256Hex(bytes.buffer.slice(0) as ArrayBuffer)).toBe(ABC_SHA256)
  })

  it('понимает формат sha256sum и голый хэш', () => {
    expect(normalizeChecksum(`${ABC_SHA256}  sdacha-1.8.0.apk`)).toBe(ABC_SHA256)
    expect(normalizeChecksum(`  ${ABC_SHA256.toUpperCase()}  `)).toBe(ABC_SHA256)
    expect(normalizeChecksum('не хэш')).toBeNull()
  })

  it('сравнивает ожидание с посчитанным', () => {
    expect(checksumMatches(ABC_SHA256, ABC_SHA256)).toBe(true)
    expect(checksumMatches(`${ABC_SHA256}  file.apk`, ABC_SHA256.toUpperCase())).toBe(true)
    expect(checksumMatches(ABC_SHA256, 'a'.repeat(64))).toBe(false)
    expect(checksumMatches(null, ABC_SHA256)).toBe(false)
    expect(checksumMatches(ABC_SHA256, '')).toBe(false)
  })

  it('разбирает base64 из нативного хранилища', () => {
    const bytes = base64ToBytes(btoa('abc'))
    expect([...bytes]).toEqual([97, 98, 99])
    // data-URL тоже приходит от некоторых реализаций
    expect([...base64ToBytes(`data:application/octet-stream;base64,${btoa('abc')}`)]).toEqual([97, 98, 99])
  })
})
