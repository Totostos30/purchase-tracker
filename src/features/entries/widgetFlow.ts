import { registerPlugin } from '@capacitor/core'
import { App } from '@capacitor/app'
import { isNativeApp } from '@/lib/platform'

/**
 * Запуск из виджета «Новая трата».
 *
 * Виджет открывает приложение с extra `NEW_EXPENSE`; нативный плагин AppLaunch
 * отдаёт этот флаг веб-части сразу после загрузки — надёжнее, чем deep link.
 * В этом режиме сразу открываем форму покупки, а после сохранения закрываем приложение.
 */

interface AppLaunchPlugin {
  get(): Promise<{ newExpense: boolean }>
}

const AppLaunch = registerPlugin<AppLaunchPlugin>('AppLaunch')

let active = false

export function widgetFlowActive(): boolean {
  return active
}

export function widgetFlowStart(): void {
  active = true
}

export function widgetFlowEnd(): void {
  active = false
}

function isWidgetUrl(url: string | undefined | null): boolean {
  return Boolean(url && /sdacha:\/\/new/.test(url))
}

/** Слушаем запуск из виджета (и повторные открытия при уже запущенном приложении) */
export function installWidgetListener(onOpen: () => void): () => void {
  if (!isNativeApp()) return () => {}

  void AppLaunch.get()
    .then((result) => {
      if (!result?.newExpense) return
      widgetFlowStart()
      onOpen()
    })
    .catch(() => {})

  // Запасной путь: deep link (если extra не дошёл)
  void App.getLaunchUrl()
    .then((result) => {
      if (!isWidgetUrl(result?.url)) return
      widgetFlowStart()
      onOpen()
    })
    .catch(() => {})

  const handle = App.addListener('appUrlOpen', (event) => {
    if (!isWidgetUrl(event.url)) return
    widgetFlowStart()
    onOpen()
  })

  return () => {
    void handle.then((listener) => listener.remove()).catch(() => {})
  }
}

/** Закрыть приложение после сохранения траты из виджета */
export async function closeAfterWidgetSave(): Promise<void> {
  if (!active) return
  active = false
  try {
    await App.exitApp()
  } catch {
    // на вебе просто ничего не делаем
  }
}
