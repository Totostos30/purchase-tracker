/** Скачивание APK обновления и запуск системного установщика. */

import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { isNativeApp } from '@/lib/platform'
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

/**
 * Скачивает APK релиза в кэш приложения.
 * Возвращает путь к файлу на устройстве (для установщика).
 */
const UPDATE_DIR = 'updates'

export async function downloadUpdate(
  release: ReleaseInfo,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<string> {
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
    // Capacitor отдаёт абсолютный путь к файлу — он и нужен установщику
    return result.path ?? `${UPDATE_DIR}/${name}`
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
