/** Настройки интеграции с ФНС: данные вводит сам пользователь. */

const KEY = 'pt.fns'

export interface FnsSettings {
  /** ИНН из личного кабинета налогоплательщика */
  inn: string
  /** Строка Device-Id: генерируется один раз на устройство */
  deviceId: string
  /** Версия приложения ФНС, которую эмулируем */
  clientVersion: string
  deviceOs: string
  /** Константа из мобильного приложения ФНС (вводит пользователь) */
  clientSecret: string
  /** Активная сессия: сохраняем, чтобы не спрашивать пароль каждый раз */
  sessionId?: string
  refreshToken?: string
  /** Когда сессия получена (мс) */
  sessionSavedAt?: number
}

export const FNS_DEFAULTS = {
  clientVersion: '2.9.0',
  deviceOs: 'Android 14',
  /**
   * client_secret мобильного приложения ФНС (iOS-сборка — значение из открытых
   * разборов API). Пользователь может заменить его в настройках, если ФНС сменит.
   */
  clientSecretIOS: 'IyvrAbKt9h/8p6a7QPh8gpkXYQ4=',
  clientSecretAndroid: 'mnALjKobrqT/sC9um4wXlamXnOo=',
} as const

/** В APK подставляем секрет Android-сборки ФНС, в остальных случаях — iOS */
function defaultSecret(): string {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const isAndroid = /Android/i.test(userAgent)
  return isAndroid ? FNS_DEFAULTS.clientSecretAndroid : FNS_DEFAULTS.clientSecretIOS
}

function randomDeviceId(): string {
  const cryptoObject = typeof crypto !== 'undefined' ? crypto : undefined
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16)
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16)
  })
}

export function readFnsSettings(): FnsSettings {
  let parsed: Partial<FnsSettings> = {}
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) parsed = JSON.parse(raw) as Partial<FnsSettings>
  } catch {
    parsed = {}
  }

  return {
    inn: parsed.inn ?? '',
    deviceId: parsed.deviceId || randomDeviceId(),
    clientVersion: parsed.clientVersion || FNS_DEFAULTS.clientVersion,
    deviceOs: parsed.deviceOs || FNS_DEFAULTS.deviceOs,
    clientSecret: parsed.clientSecret || defaultSecret(),
    ...(parsed.sessionId ? { sessionId: parsed.sessionId } : {}),
    ...(parsed.refreshToken ? { refreshToken: parsed.refreshToken } : {}),
    ...(parsed.sessionSavedAt ? { sessionSavedAt: parsed.sessionSavedAt } : {}),
  }
}

export function writeFnsSettings(patch: Partial<FnsSettings>): FnsSettings {
  const next: FnsSettings = { ...readFnsSettings(), ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* приватный режим — интеграция просто не сохранится */
  }
  return next
}

export function clearFnsSession(): void {
  const current = readFnsSettings()
  localStorage.setItem(
    KEY,
    JSON.stringify({ ...current, sessionId: undefined, refreshToken: undefined, sessionSavedAt: undefined }),
  )
}

export function hasFnsSession(): boolean {
  const settings = readFnsSettings()
  return Boolean(settings.sessionId && settings.refreshToken)
}

/** Пароль от ЛК не храним: он нужен только для входа и продления сессии вручную */
export function fnsReady(): boolean {
  const settings = readFnsSettings()
  return Boolean(settings.inn && settings.clientSecret)
}
