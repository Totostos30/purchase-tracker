import { db } from '@/db/db'
import { isNativeApp } from '@/lib/platform'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/**
 * Фото чеков вне приложения.
 *
 * Браузер не умеет писать в галерею Android напрямую — это ограничение платформы.
 * Что работает:
 *  • «Сохранить в галерею» — через системный лист (Web Share с файлом);
 *  • на компьютере — выбрать папку один раз (File System Access API) и писать туда
 *    автоматически, плюс брать готовые снимки из этой папки.
 * В APK-сборке это заменится на нативное сохранение в Pictures/Сдача.
 */

const SETTING_KEY = 'photoArchive'

interface DirectoryHandleLike {
  name: string
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  values?: () => AsyncIterableIterator<FileSystemHandleLike>
  getFileHandle?: (name: string, opts?: { create?: boolean }) => Promise<FileHandleLike>
}

interface FileHandleLike {
  getFile: () => Promise<File>
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory'
  name: string
}

export function supportsFolderPicker(): boolean {
  if (isNativeApp()) return false
  return typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

/** Папка архива внутри APK: «Сдача» в Документах */
export const NATIVE_FOLDER = 'Сдача'
export const NATIVE_FOLDER_LABEL = 'Документы/Сдача'

/** Сколько последних чеков показываем и кэшируем */
export const MAX_RECEIPT_PHOTOS = 9

const IMAGE_NAME = /\.(jpe?g|png|webp|heic)$/i

/** Работает ли архив фото внутри APK */
export function supportsNativeArchive(): boolean {
  return isNativeApp()
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(new Error('Не удалось прочитать фото'))
    reader.readAsDataURL(blob)
  })
}

async function nativeSavePhoto(blob: Blob, name: string): Promise<string | null> {
  try {
    await Filesystem.writeFile({
      path: `${NATIVE_FOLDER}/${name}`,
      data: await blobToBase64(blob),
      directory: Directory.Documents,
      recursive: true,
    })
    return name
  } catch {
    return null
  }
}

async function nativeListEntries(limit: number): Promise<FolderEntry[]> {
  try {
    const listing = await Filesystem.readdir({ path: NATIVE_FOLDER, directory: Directory.Documents })
    return listing.files
      .filter((entry) => entry.type !== 'directory' && IMAGE_NAME.test(entry.name))
      .sort((a, b) => b.name.localeCompare(a.name))
      .slice(0, limit)
      .map((entry) => ({ name: entry.name, size: entry.size, mtime: entry.mtime }))
  } catch {
    return []
  }
}

async function nativeLoadPhoto(name: string): Promise<File> {
  const file = await Filesystem.readFile({
    path: `${NATIVE_FOLDER}/${name}`,
    directory: Directory.Documents,
  })
  const base64 = typeof file.data === 'string' ? file.data : ''
  if (!base64) throw new Error('Пустой файл')
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'image/jpeg' })
  return new File([blob], name, { type: 'image/jpeg' })
}

export function supportsFileShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
}

async function readHandle(): Promise<DirectoryHandleLike | null> {
  const row = await db.settings.get(SETTING_KEY)
  const handle = row?.value as DirectoryHandleLike | undefined
  return handle ?? null
}

async function writeHandle(handle: DirectoryHandleLike | null): Promise<void> {
  if (handle) await db.settings.put({ key: SETTING_KEY, value: handle })
  else await db.settings.delete(SETTING_KEY)
}

/** Спросить папку у пользователя (только ПК/Chrome) */
export async function choosePhotoFolder(): Promise<string | null> {
  const picker = (window as unknown as { showDirectoryPicker?: (o: object) => Promise<DirectoryHandleLike> })
    .showDirectoryPicker
  if (!picker) throw new Error('Браузер не умеет выбирать папку')
  const handle = await picker({ id: 'receipts', mode: 'readwrite' })
  await writeHandle(handle)
  return handle.name
}

export async function photoFolderName(): Promise<string | null> {
  if (isNativeApp()) return NATIVE_FOLDER_LABEL
  const handle = await readHandle()
  return handle?.name ?? null
}

export async function forgetPhotoFolder(): Promise<void> {
  await writeHandle(null)
}

async function ensurePermission(handle: DirectoryHandleLike): Promise<boolean> {
  try {
    const state = (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
    if (state === 'granted') return true
    const asked = (await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'denied'
    return asked === 'granted'
  } catch {
    return false
  }
}

function fileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `receipt-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.jpg`
}

/** Записать фото в выбранную папку. Возвращает имя файла или null */
export async function savePhotoToFolder(blob: Blob, name = fileName()): Promise<string | null> {
  if (isNativeApp()) return nativeSavePhoto(blob, name)
  const handle = await readHandle()
  if (!handle?.getFileHandle) return null
  if (!(await ensurePermission(handle))) return null
  try {
    const fileHandle = await handle.getFileHandle(name, { create: true })
    const writable = await fileHandle.createWritable()
    await writable.write(blob)
    await writable.close()
    return name
  } catch {
    return null
  }
}

export interface FolderEntry {
  name: string
  size?: number
  mtime?: number
}

/**
 * Последние фото из папки — без чтения содержимого.
 * Байты читаются только когда реально нужна миниатюра или выбранный снимок.
 */
export async function listPhotoEntries(limit = MAX_RECEIPT_PHOTOS): Promise<FolderEntry[]> {
  if (isNativeApp()) return nativeListEntries(limit)

  const handle = await readHandle()
  if (!handle?.values || !handle.getFileHandle) return []
  if (!(await ensurePermission(handle))) return []

  const names: string[] = []
  try {
    for await (const entry of handle.values()) {
      if (entry.kind === 'file' && IMAGE_NAME.test(entry.name)) names.push(entry.name)
    }
  } catch {
    return []
  }

  names.sort((a, b) => b.localeCompare(a))
  const result: FolderEntry[] = []
  for (const name of names.slice(0, limit)) {
    try {
      const fileHandle = await handle.getFileHandle(name)
      // getFile() отдаёт File лениво: байты читаются только при декодировании
      const file = await fileHandle.getFile()
      result.push({ name, size: file.size, mtime: file.lastModified })
    } catch {
      // файл пропал — пропускаем
    }
  }
  return result
}

/** Прочитать фото целиком (для отправки в модель) */
export async function loadFolderPhoto(entry: FolderEntry): Promise<File> {
  if (isNativeApp()) return nativeLoadPhoto(entry.name)
  const handle = await readHandle()
  if (!handle?.getFileHandle) throw new Error('Папка с фото недоступна')
  const fileHandle = await handle.getFileHandle(entry.name)
  return fileHandle.getFile()
}

/** «Сохранить в галерею» через системный лист */
export async function sharePhoto(blob: Blob, name = fileName()): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const path = `${NATIVE_FOLDER}/${name}`
      await Filesystem.writeFile({
        path,
        data: await blobToBase64(blob),
        directory: Directory.Cache,
        recursive: true,
      })
      const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
      await Share.share({ title: 'Фото чека', url: uri, dialogTitle: 'Сохранить фото чека' })
      return true
    } catch {
      return false
    }
  }
  if (!supportsFileShare()) return false
  try {
    const file = new File([blob], name.endsWith('.jpg') ? name : `${name}.jpg`, { type: 'image/jpeg' })
    if (!navigator.canShare({ files: [file] })) return false
    await navigator.share({ files: [file], title: 'Фото чека' })
    return true
  } catch {
    return false
  }
}

/** Резервный путь: скачать файл (на Android попадёт в «Загрузки») */
export function downloadPhoto(blob: Blob, name = fileName()): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
