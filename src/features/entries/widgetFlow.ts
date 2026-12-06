import { App } from '@capacitor/app'
import { isNativeApp } from '@/lib/platform'

/**
 * Запуск из виджета «Новая трата».
 *
 * Виджет открывает приложение по адресу `sdacha://new`. В этом режиме сразу
 * показываем форму покупки, а после сохранения закрываем приложение —
 * человек вернулся на домашний экран.
 */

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

/** Слушаем запуск и повторные открытия (приложение в singleTask) */
export function installWidgetListener(onOpen: () => void): () => void {
  if (!isNativeApp()) return () => {}

  void App.getLaunchUrl()
    .then((result) => {
      if (isWidgetUrl(result?.url)) {
        widgetFlowStart()
        onOpen()
      }
    })
    .catch(() => {})

  const handle = App.addListener('appUrlOpen', (event) => {
    if (isWidgetUrl(event.url)) {
      widgetFlowStart()
      onOpen()
    }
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
