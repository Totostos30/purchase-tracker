/**
 * SHA-256 скачанного APK.
 *
 * Вместе с APK релиз публикует файл `sdacha-<версия>.apk.sha256` (вывод
 * `sha256sum`). Приложение считает хэш скачанного файла и сравнивает: битый
 * или подменённый APK не должен попасть в установщик. Ключ подписи Android
 * всё равно проверяется системой — это дешёвая страховка от обрыва загрузки.
 */

const HEX64 = /[0-9a-f]{64}/i

/** Из текста `<hash>  sdacha.apk` (или просто хэша) — 64 hex в нижнем регистре */
export function normalizeChecksum(text: string): string | null {
  if (!text) return null
  const match = text.trim().match(HEX64)
  return match ? match[0].toLowerCase() : null
}

/** Совпадает ли ожидаемый хэш с посчитанным. Пустое ожидание — не проверка. */
export function checksumMatches(expected: string | null | undefined, actual: string): boolean {
  const want = expected ? normalizeChecksum(expected) : null
  const got = normalizeChecksum(actual)
  if (!want || !got) return false
  return want === got
}

function toBuffer(data: Uint8Array | ArrayBuffer): ArrayBuffer {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data)
  // Копия ровно по размеру: digest не принимает подвью с чужим буфером
  const buffer = new ArrayBuffer(view.byteLength)
  new Uint8Array(buffer).set(view)
  return buffer
}

/** SHA-256 в hex. В браузере, WebView и Node — через WebCrypto. */
export async function sha256Hex(data: Uint8Array | ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toBuffer(data))
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

/** base64 (как отдаёт Capacitor Filesystem) → байты */
export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '')
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}
