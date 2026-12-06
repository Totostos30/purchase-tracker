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
