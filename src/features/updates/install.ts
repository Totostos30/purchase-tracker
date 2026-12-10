/** Скачивание APK обновления, проверка SHA-256 и запуск системного установщика. */

import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { isNativeApp } from '@/lib/platform'
import { base64ToBytes, checksumMatches, normalizeChecksum, sha256Hex } from '@/lib/checksum'
import { checkForUpdate, RELEASES_PAGE, type ReleaseInfo, type UpdateStatus } from '@/lib/updates'

interface ApkInstallerPlugin {
  canInstall(): Promise<{ allowed: boolean }>
  openSettings(): Promise<void>
  install(options: { path: string; exitAfter?: boolean }): Promise<{ opened: boolean }>
}

const ApkInstaller = registerPlugin<ApkInstallerPlugin>('ApkInstaller')

export interface DownloadProgress {
  loaded: number
  total: number
}

export interface DownloadResult {
  /** путь к файлу на устройстве (для установщика) */
  path: string
  /** SHA-256 сошёлся с опубликованным рядом с релизом */
  checksumVerified: boolean
}

/**
 * Скачивает APK релиза в кэш приложения и проверяет контрольную сумму.
 * Возвращает путь к файлу и признак проверки.
 */
const UPDATE_DIR = 'updates'

/** Ожидаемый SHA-256 из файла `*.apk.sha256` рядом с релизом */
async function expectedChecksum(release: ReleaseInfo): Promise<string | null> {
  if (!release.sha256Url) return null
  try {
    const response = await fetch(release.sha256Url, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) return null
    return normalizeChecksum(await response.text())
  } catch {
    // Нет сети/файла — установку не блокируем, но и «проверено» не обещаем
    return null
  }
}

async function fileSha256(path: string): Promise<string | null> {
  try {
    const file = await Filesystem.readFile({ path, directory: Directory.Cache })
    const base64 = typeof file.data === 'string' ? file.data : ''
    if (!base64) return null
    return await sha256Hex(base64ToBytes(base64))
  } catch {
    return null
  }
}

export async function downloadUpdate(
  release: ReleaseInfo,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<DownloadResult> {
  const name = `sdacha-${release.version}.apk`

  // downloadFile не создаёт каталог сам — иначе ENOENT на …/cache/updates/…
  try {
    await Filesystem.mkdir({ path: UPDATE_DIR, directory: Directory.Cache, recursive: true })
  } catch {
    // папка уже есть
  }

  const listener = await Filesystem.addListener('progress', (event) => {
    onProgress?.({ loaded: event.bytes, total: event.contentLength ?? 0 })
  })

  try {
    const result = await Filesystem.downloadFile({
      url: release.apkUrl,
      path: `${UPDATE_DIR}/${name}`,
      directory: Directory.Cache,
    })

    // Capacitor отдаёт абсолютный путь, но иногда относительный — оба годятся
    const path = result.path ?? `${UPDATE_DIR}/${name}`

    const expected = await expectedChecksum(release)
    if (!expected) return { path, checksumVerified: false }

    const actual = await fileSha256(path.startsWith('/') ? path : `${UPDATE_DIR}/${name}`)
    if (!checksumMatches(expected, actual ?? '')) {
      // Битый файл не отдаём установщику: удаляем и объясняем, что делать
      await Filesystem.deleteFile({
        path: path.startsWith('/') ? path : `${UPDATE_DIR}/${name}`,
        directory: Directory.Cache,
      }).catch(() => undefined)
      throw new Error(
        'Скачанный APK не совпал по контрольной сумме — файл повреждён при загрузке. Попробуйте ещё раз или скачайте APK вручную.',
      )
    }

    return { path, checksumVerified: true }
  } finally {
    try {
      await listener.remove()
    } catch {
      /* слушатель уже снят */
    }
  }
}

/** Открыть системный установщик для скачанного APK */
export async function installUpdate(path: string): Promise<void> {
  let absolute = path

  // Если путь относительный — превращаем в абсолютный через Filesystem
  if (!absolute.startsWith('/')) {
    const { uri } = await Filesystem.getUri({
      path: `${UPDATE_DIR}/${path.split('/').pop() ?? path}`,
      directory: Directory.Cache,
    })
    absolute = uri.replace('file://', '')
  }

  const allowed = await ApkInstaller.canInstall().catch(() => ({ allowed: true }))
  if (!allowed.allowed) {
    await ApkInstaller.openSettings()
    throw new Error('Разрешите установку из «Сдачи» в настройках Android и нажмите ещё раз')
  }

  // exitAfter: приложение закроется само — иначе WebView останется в памяти
  // со старыми файлами и следующий запуск покажет старую версию
  await ApkInstaller.install({ path: absolute, exitAfter: true })
}

/** Что делать в браузере: открыть страницу релизов */
export function openReleasesPage(): void {
  window.open(RELEASES_PAGE, '_blank', 'noopener')
}

export function canInstallApk(): boolean {
  return isNativeApp() && Capacitor.isPluginAvailable('ApkInstaller')
}

export { checkForUpdate, RELEASES_PAGE }
export type { ReleaseInfo, UpdateStatus }
