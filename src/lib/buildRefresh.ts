/**
 * Смена сборки внутри APK: WebView может держать старые файлы после обновления
 * приложения. Логика вынесена из `main.tsx` отдельным модулем, чтобы её можно
 * было проверить юнит-тестом: ошибка здесь = «старый интерфейс после обновления».
 */

export const BUILD_KEY = 'pt.build'

/** Идентификатор сборки: версия + коммит. Меняется при каждом релизе. */
export function buildId(version: string, commit: string): string {
  return `${version}|${commit}`
}

export interface RefreshPlan {
  /** Записать текущий идентификатор в хранилище */
  remember: boolean
  /** Почистить service worker и кэши и перезагрузиться один раз */
  reload: boolean
}

/**
 * Что делать при запуске:
 *  • в браузере (PWA) — ничего, service worker обновляется сам;
 *  • в APK при первом запуске после установки — только запомнить сборку;
 *  • в APK после обновления поверх старой версии — почистить кэши и перезагрузиться.
 */
export function planRefresh(stored: string | null, current: string, native: boolean): RefreshPlan {
  if (!native) return { remember: false, reload: false }
  if (stored === current) return { remember: false, reload: false }
  if (!stored) return { remember: true, reload: false }
  return { remember: true, reload: true }
}
