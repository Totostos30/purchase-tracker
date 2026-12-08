/** Скачивание APK обновления и запуск системного установщика. */

import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { isNativeApp } from '@/lib/platform'
import { checkForUpdate, RELEASES_PAGE, type ReleaseInfo, type UpdateStatus } from '@/lib/updates'

interface ApkInstallerPlugin {
  canInstall(): Promise<{ allowed: boolean }>
  openSettings(): Promise<void>
  install(options: { path: string }): Promise<{ opened: boolean }>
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
export async function downloadUpdate(
  release: ReleaseInfo,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<string> {
  const name = `sdacha-${release.version}.apk`

  const listener = await Filesystem.addListener('progress', (event) => {
    onProgress?.({ loaded: event.bytes, total: event.contentLength ?? 0 })
  })

  try {
    const result = await Filesystem.downloadFile({
      url: release.apkUrl,
      path: `updates/${name}`,
      directory: Directory.Cache,
      recursive: true,
    })
    return result.path ?? `updates/${name}`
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
  const fileName = path.split('/').pop() ?? path
  const { uri } = await Filesystem.getUri({
    path: `updates/${fileName}`,
    directory: Directory.Cache,
  })

  const allowed = await ApkInstaller.canInstall().catch(() => ({ allowed: true }))
  if (!allowed.allowed) {
    await ApkInstaller.openSettings()
    throw new Error('Разрешите установку из «Сдачи» в настройках Android и нажмите ещё раз')
  }

  await ApkInstaller.install({ path: uri.replace('file://', '') })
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
