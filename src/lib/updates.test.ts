import { describe, expect, it } from 'vitest'
import { compareVersions, isNewer, parseRelease, pickApk } from '@/lib/updates'

describe('обновления из GitHub', () => {
  it('сравнивает версии как числа, а не строки', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0)
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0)
    expect(compareVersions('1.3.0', '1.3.0')).toBe(0)
    expect(compareVersions('v1.3.0', '1.2.9')).toBeGreaterThan(0)
    expect(compareVersions('1.3', '1.3.1')).toBeLessThan(0)
  })

  it('понимает, что новее, а что нет', () => {
    expect(isNewer('1.4.0', '1.3.1')).toBe(true)
    expect(isNewer('1.3.1', '1.3.1')).toBe(false)
    expect(isNewer('1.2.0', '1.3.0')).toBe(false)
  })

  it('выбирает APK из ассетов релиза', () => {
    const assets = [
      { name: 'checksums.txt', browser_download_url: 'https://example.com/a.txt', size: 10 },
      { name: 'sdacha-1.4.0.apk', browser_download_url: 'https://example.com/a.apk', size: 1_700_000 },
    ]
    expect(pickApk(assets)).toEqual({
      url: 'https://example.com/a.apk',
      size: 1_700_000,
      name: 'sdacha-1.4.0.apk',
    })
    expect(pickApk([{ name: 'readme.md' }])).toBeNull()

    // Несколько APK: берём тот, что совпадает с версией релиза
    const mixed = [
      { name: 'sdacha-1.3.0.apk', browser_download_url: 'https://example.com/old.apk', size: 2_000_000 },
      { name: 'sdacha-1.3.2.apk', browser_download_url: 'https://example.com/new.apk', size: 1_600_000 },
    ]
    expect(pickApk(mixed, 'v1.3.2')?.url).toBe('https://example.com/new.apk')
    // Без совпадения по имени — самый крупный
    expect(pickApk(mixed, 'v9.9.9')?.url).toBe('https://example.com/old.apk')
    expect(pickApk('нет')).toBeNull()
  })

  it('разбирает ответ GitHub', () => {
    const release = parseRelease({
      tag_name: 'v1.4.0',
      name: 'Сдача 1.4.0',
      body: 'Что нового',
      published_at: '2026-12-08T10:00:00Z',
      assets: [{ name: 'sdacha-1.4.0.apk', browser_download_url: 'https://example.com/a.apk', size: 123 }],
    })

    expect(release?.version).toBe('1.4.0')
    expect(release?.apkUrl).toBe('https://example.com/a.apk')
    expect(release?.name).toBe('Сдача 1.4.0')
  })

  it('черновик без APK не считается обновлением', () => {
    expect(parseRelease({ tag_name: 'v9.9.9', draft: true })).toBeNull()
    expect(parseRelease({ tag_name: 'v9.9.9', assets: [] })).toBeNull()
    expect(parseRelease(null)).toBeNull()
  })
})
