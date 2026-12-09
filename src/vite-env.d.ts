/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Ключ anymodel.org для распознавания чеков */
  readonly VITE_ANYMODEL_KEY?: string
  /** id модели (необязательно) */
  readonly VITE_ANYMODEL_MODEL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Подставляется сборкой из vite.config.ts */
declare const __APP_VERSION__: string
declare const __BUILD_COMMIT__: string
declare const __BUILD_TIME__: string

/** Регистрация service worker из vite-plugin-pwa (только для веба) */
declare module 'virtual:pwa-register' {
  export function registerSW(options?: {
    immediate?: boolean
    onNeedRefresh?: () => void
    onOfflineReady?: () => void
    onRegistered?: (registration: ServiceWorkerRegistration | undefined) => void
    onRegisterError?: (error: unknown) => void
  }): (reloadPage?: boolean) => Promise<void>
}
