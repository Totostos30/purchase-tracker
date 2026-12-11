import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { db } from '@/db/db'
import { isNativeApp } from '@/lib/platform'

/**
 * Файлы бэкапов: где они лежат и как их показать.
 *
 * APK: общая папка «Документы/Сдача» — там же, где архив фото чеков. Экспорт
 * пишет туда, кнопка с папкой показывает список и даёт сохранить/восстановить.
 * Веб: браузер не даёт читать «Загрузки», поэтому можно выбрать папку
 * (File System Access API) — тогда экспорт пишется туда и список читается из неё.
 */

export const NATIVE_FOLDER = 'Сдача'
export const NATIVE_FOLDER_LABEL = 'Документы/Сдача'
const SETTING_KEY = 'backupFolder'
const LAST_BACKUP_KEY = 'pt.lastBackupAt'

/** Когда последний раз сохраняли копию (для строки статуса в настройках) */
export function markBackupSaved(at = Date.now()): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(at))
  } catch {
    /* приватный режим */
  }
}

export function readLastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY)
    const value = raw ? Number(raw) : Number.NaN
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}

export interface BackupEntry {
  name: string
  /** человеческая подпись: «10.12.2026, 21:05» */
  label: string
  size?: number
}

export type BackupDelivery = 'folder' | 'download' | 'cancelled'

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`
}

/** «backup-2026-12-10-2105.json» → «10.12.2026, 21:05»; старый формат тоже понимаем */
export function backupLabel(name: string): string {
  const current = name.match(/^backup-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.json$/i)
  if (current) return `${current[3]}.${current[2]}.${current[1]}, ${current[4]}:${current[5]}`
  const legacy = name.match(/^purchase-tracker-(\d{4})-(\d{2})-(\d{2})\.json$/i)
  if (legacy) return `${legacy[3]}.${legacy[2]}.${legacy[1]}`
  return name
}

/** Имя бэкапа, совместимое с папкой приложения */
export function backupFileFilter(name: string): boolean {
  return /^(backup|purchase-tracker)-.*\.json$/i.test(name)
}

/** Имя для копии файла, выбранного вручную: сохраняем исходное, если оно наше */
export function importCopyName(originalName: string): string {
  const base = originalName.split(/[\\/]/).pop()?.trim() ?? ''
  if (base && backupFileFilter(base)) return base
  return backupFileName()
}

export function humanFileSize(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return ''
  const units = ['Б', 'КБ', 'МБ']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const rounded = value >= 10 || unit === 0 ? Math.round(value) : Math.round(value * 10) / 10
  return `${String(rounded).replace('.', ',')} ${units[unit]}`
}

function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

function base64ToBlob(base64: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: 'application/json' })
}

/* ------------------------------- APK ---------------------------------- */

export async function saveNativeBackup(name: string, json: string): Promise<boolean> {
  try {
    await Filesystem.writeFile({
      path: `${NATIVE_FOLDER}/${name}`,
      data: textToBase64(json),
      directory: Directory.Documents,
      recursive: true,
    })
    return true
  } catch {
    return false
  }
}

/** Только для e2e: в dev-режиме список можно подменить без реальной папки */
function devMockBackups(): BackupEntry[] | null {
  if (!import.meta.env.DEV) return null
  const mocked = (window as unknown as { __mockBackups?: BackupEntry[] }).__mockBackups
  if (!Array.isArray(mocked)) return null
  return [...mocked].sort((a, b) => b.name.localeCompare(a.name))
}

export async function listNativeBackups(): Promise<BackupEntry[]> {
  const mocked = devMockBackups()
  if (mocked) return mocked
  try {
    const listing = await Filesystem.readdir({ path: NATIVE_FOLDER, directory: Directory.Documents })
    return listing.files
      .filter((file) => backupFileFilter(file.name))
      .map((file) => ({ name: file.name, label: backupLabel(file.name), size: file.size }))
      .sort((a, b) => b.name.localeCompare(a.name))
  } catch {
    return []
  }
}

export async function readNativeBackup(name: string): Promise<File> {
  const file = await Filesystem.readFile({ path: `${NATIVE_FOLDER}/${name}`, directory: Directory.Documents })
  const data = typeof file.data === 'string' ? file.data : ''
  return new File([base64ToBlob(data)], name, { type: 'application/json' })
}

export async function shareNativeBackup(name: string): Promise<boolean> {
  try {
    const { uri } = await Filesystem.getUri({ path: `${NATIVE_FOLDER}/${name}`, directory: Directory.Documents })
    await Share.share({ title: 'Бэкап «Сдачи»', url: uri, dialogTitle: 'Сохранить бэкап' })
    return true
  } catch {
    return false
  }
}

/** Запасной путь APK: кладём JSON в кэш и открываем системный лист */
async function shareFromCache(name: string, json: string): Promise<boolean> {
  try {
    await Filesystem.writeFile({
      path: name,
      data: textToBase64(json),
      directory: Directory.Cache,
      recursive: true,
    })
    const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache })
    await Share.share({ title: 'Бэкап «Сдачи»', url: uri, dialogTitle: 'Сохранить бэкап' })
    return true
  } catch {
    return false
  }
}

/* ------------------------------- Веб ---------------------------------- */

interface BackupDirectoryHandle {
  name: string
  queryPermission?: (options: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (options: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  values?: () => AsyncIterableIterator<{ kind: 'file' | 'directory'; name: string }>
  getFileHandle?: (name: string, options?: { create?: boolean }) => Promise<{
    getFile: () => Promise<File>
    createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>
  }>
}

export function supportsBackupFolderPicker(): boolean {
  if (isNativeApp()) return false
  return typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

async function readHandle(): Promise<BackupDirectoryHandle | null> {
  const row = await db.settings.get(SETTING_KEY)
  return (row?.value as BackupDirectoryHandle | undefined) ?? null
}

async function ensurePermission(handle: BackupDirectoryHandle): Promise<boolean> {
  try {
    const state = (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
    if (state === 'granted') return true
    return (await handle.requestPermission?.({ mode: 'readwrite' })) === 'granted'
  } catch {
    return false
  }
}

export async function chooseBackupFolder(): Promise<string | null> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (options: object) => Promise<BackupDirectoryHandle>
  }).showDirectoryPicker
  if (!picker) throw new Error('Браузер не умеет выбирать папку')
  const handle = await picker({ id: 'backups', mode: 'readwrite' })
  await db.settings.put({ key: SETTING_KEY, value: handle })
  return handle.name
}

export async function backupFolderName(): Promise<string | null> {
  if (isNativeApp()) return NATIVE_FOLDER_LABEL
  return (await readHandle())?.name ?? null
}

export async function listWebBackups(): Promise<BackupEntry[]> {
  const mocked = devMockBackups()
  if (mocked) return mocked
  const handle = await readHandle()
  if (!handle?.values) return []
  if (!(await ensurePermission(handle))) return []
  const names: BackupEntry[] = []
  try {
    for await (const entry of handle.values()) {
      if (entry.kind !== 'file' || !backupFileFilter(entry.name)) continue
      names.push({ name: entry.name, label: backupLabel(entry.name) })
    }
  } catch {
    return []
  }
  return names.sort((a, b) => b.name.localeCompare(a.name))
}

export async function readWebBackup(name: string): Promise<File> {
  const handle = await readHandle()
  if (!handle?.getFileHandle) throw new Error('Папка бэкапов недоступна')
  const fileHandle = await handle.getFileHandle(name)
  return fileHandle.getFile()
}

async function saveWebBackup(name: string, json: string): Promise<boolean> {
  const handle = await readHandle()
  if (!handle?.getFileHandle) return false
  if (!(await ensurePermission(handle))) return false
  try {
    const fileHandle = await handle.getFileHandle(name, { create: true })
    const writable = await fileHandle.createWritable()
    await writable.write(new Blob([json], { type: 'application/json' }))
    await writable.close()
    return true
  } catch {
    return false
  }
}

export async function shareWebBackup(name: string): Promise<boolean> {
  try {
    const file = await readWebBackup(name)
    if (!navigator.canShare?.({ files: [file] })) return false
    await navigator.share({ files: [file], title: 'Бэкап «Сдачи»' })
    return true
  } catch {
    return false
  }
}

export async function removeWebFolder(): Promise<void> {
  await db.settings.delete(SETTING_KEY)
}

/* --------------------------- доставка файла ---------------------------- */

function downloadBlob(json: string, name: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/**
 * Положить файл в папку бэкапов приложения без скачивания.
 * Нужно при импорте файла «с устройства»: копия сразу появляется в списке
 * «Бэкапы», чтобы хранилище и папка приложения не расходились.
 */
export async function saveBackupToFolder(name: string, json: string): Promise<boolean> {
  if (isNativeApp()) return saveNativeBackup(name, json)
  return saveWebBackup(name, json)
}

/**
 * Куда сохранить бэкап: в APK — в «Документы/Сдача» (иначе системный лист),
 * в вебе — в выбранную папку, а если её нет — обычное скачивание.
 */
export async function deliverBackup(json: string): Promise<BackupDelivery> {  const name = backupFileName()

  if (isNativeApp()) {
    if (await saveNativeBackup(name, json)) {
      markBackupSaved()
      return 'folder'
    }
    return (await shareFromCache(name, json)) ? 'folder' : 'cancelled'
  }

  if (supportsBackupFolderPicker() && (await readHandle())) {
    if (await saveWebBackup(name, json)) {
      markBackupSaved()
      return 'folder'
    }
  }

  downloadBlob(json, name)
  markBackupSaved()
  return 'download'
}
