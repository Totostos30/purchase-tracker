/**
 * Проверка обновлений через GitHub Releases.
 *
 * Приложение спрашивает последний релиз репозитория, сравнивает версию
 * с текущей и, если появилась новая, предлагает скачать APK и открыть
 * системный установщик. Никаких серверов — только публичный API GitHub.
 */

export const REPO = 'Totostos30/purchase-tracker'
export const RELEASES_PAGE = `https://github.com/${REPO}/releases`

export interface ReleaseInfo {
  /** '1.4.0' из тега v1.4.0 */
  version: string
  tag: string
  /** прямая ссылка на APK из assets релиза */
  apkUrl: string
  apkSize: number
  name: string
  publishedAt: string
  notes: string
  /** ссылка на файл с SHA-256 APK (публикуется вместе с релизом) */
  sha256Url: string | null
}

export type UpdateStatus =
  | { kind: 'none'; current: string; latest: string | null }
  | { kind: 'available'; current: string; release: ReleaseInfo }
  | { kind: 'error'; current: string; message: string }

/** Сравнение версий: возвращает <0, 0, >0 как обычный semver по числам */
export function compareVersions(a: string, b: string): number {
  const parse = (value: string) =>
    value
      .replace(/^v/i, '')
      .split(/[.-]/)
      .map((part) => Number.parseInt(part, 10))
      .map((part) => (Number.isFinite(part) ? part : 0))

  const left = parse(a)
  const right = parse(b)
  const length = Math.max(left.length, right.length)

  for (let index = 0; index < length; index += 1) {
    const first = left[index] ?? 0
    const second = right[index] ?? 0
    if (first !== second) return first - second
  }
  return 0
}

export function isNewer(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0
}

/**
 * Выбрать APK из assets релиза.
 * В старых релизах могло остаться несколько файлов, поэтому сначала ищем тот,
 * в имени которого есть версия релиза, и только потом берём любой APK.
 */
export function pickApk(
  assets: unknown,
  version = '',
): { url: string; size: number; name: string } | null {
  if (!Array.isArray(assets)) return null

  const candidates: { url: string; size: number; name: string }[] = []
  for (const asset of assets) {
    if (!asset || typeof asset !== 'object') continue
    const record = asset as { name?: unknown; browser_download_url?: unknown; size?: unknown }
    const name = typeof record.name === 'string' ? record.name : ''
    if (!name.toLowerCase().endsWith('.apk')) continue
    if (typeof record.browser_download_url !== 'string') continue
    candidates.push({
      url: record.browser_download_url,
      size: typeof record.size === 'number' ? record.size : 0,
      name,
    })
  }
  if (candidates.length === 0) return null

  const wanted = version.replace(/^v/i, '')
  if (wanted) {
    const match = candidates.find((candidate) => candidate.name.includes(wanted))
    if (match) return match
  }

  // Запасной путь: самый крупный файл — обычно это и есть APK нужной версии
  return candidates.sort((a, b) => b.size - a.size)[0] ?? null
}

/**
 * Файл с контрольной суммой из assets релиза (`*.apk.sha256`).
 * Сначала ищем тот, что относится к версии, иначе — любой.
 */
export function pickChecksum(assets: unknown, version = ''): string | null {
  if (!Array.isArray(assets)) return null

  const urls: { url: string; name: string }[] = []
  for (const asset of assets) {
    if (!asset || typeof asset !== 'object') continue
    const record = asset as { name?: unknown; browser_download_url?: unknown }
    if (typeof record.name !== 'string' || typeof record.browser_download_url !== 'string') continue
    if (!/\.sha256$/i.test(record.name)) continue
    urls.push({ url: record.browser_download_url, name: record.name })
  }
  if (urls.length === 0) return null

  const wanted = version.replace(/^v/i, '')
  if (wanted) {
    const match = urls.find((item) => item.name.includes(wanted))
    if (match) return match.url
  }
  return urls[0]?.url ?? null
}

/** Разбор ответа GitHub в наш ReleaseInfo */
export function parseRelease(payload: unknown): ReleaseInfo | null {
  if (!payload || typeof payload !== 'object') return null
  const data = payload as {
    tag_name?: unknown
    name?: unknown
    body?: unknown
    published_at?: unknown
    assets?: unknown
    draft?: unknown
    prerelease?: unknown
  }
  if (data.draft === true) return null

  const tag = typeof data.tag_name === 'string' ? data.tag_name : ''
  if (!tag) return null
  const apk = pickApk(data.assets, tag)
  if (!apk) return null

  return {
    version: tag.replace(/^v/i, ''),
    tag,
    apkUrl: apk.url,
    apkSize: apk.size,
    name: typeof data.name === 'string' && data.name ? data.name : tag,
    publishedAt: typeof data.published_at === 'string' ? data.published_at : '',
    notes: typeof data.body === 'string' ? data.body.slice(0, 400) : '',
    sha256Url: pickChecksum(data.assets, tag),
  }
}

const CACHE_KEY = 'pt.lastUpdateCheck'
const CACHE_TTL = 60 * 60 * 1000

interface CachedCheck {
  at: number
  latest: string | null
}

/** Последний известный релиз (для ненавязчивой плашки «доступно обновление») */
export function cachedRelease(): CachedCheck | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as CachedCheck
  } catch {
    return null
  }
}

function cacheRelease(latest: string | null): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), latest }))
  } catch {
    /* приватный режим — не критично */
  }
}

/**
 * Проверить обновление. `force` игнорирует часовой кэш (кнопка в настройках).
 */
export async function checkForUpdate(current: string, force = false): Promise<UpdateStatus> {
  const cached = cachedRelease()
  if (!force && cached && Date.now() - cached.at < CACHE_TTL) {
    if (cached.latest && isNewer(cached.latest, current)) {
      // Кэш говорит «есть новее» — всё равно сходим за ссылкой на APK
    } else if (cached.latest === null) {
      return { kind: 'none', current, latest: null }
    }
  }

  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 404) {
      cacheRelease(null)
      return { kind: 'none', current, latest: null }
    }
    if (!response.ok) {
      return { kind: 'error', current, message: `GitHub ответил ${response.status}` }
    }

    const release = parseRelease(await response.json())
    if (!release) {
      cacheRelease(null)
      return { kind: 'none', current, latest: null }
    }

    cacheRelease(release.version)
    if (isNewer(release.version, current)) {
      return { kind: 'available', current, release }
    }
    return { kind: 'none', current, latest: release.version }
  } catch (error) {
    const message =
      error instanceof DOMException && error.name === 'TimeoutError'
        ? 'GitHub не ответил за 15 секунд'
        : 'Нет связи с GitHub'
    return { kind: 'error', current, message }
  }
}

/** Человеческий размер файла */
export function humanSize(bytes: number): string {
  if (!bytes) return ''
  const mb = bytes / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} МБ` : `${Math.round(bytes / 1024)} КБ`
}
