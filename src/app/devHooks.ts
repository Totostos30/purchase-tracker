import { showDevTools } from '@/lib/settings'

/**
 * Тестовые хуки для скриншотов и аудита: в интерфейсе кнопок «демо-данные»
 * и «очистить всё» больше нет, но e2e-скриптам нужно чем-то наполнять базу.
 *
 * Доступно только в режиме разработки или при `?dev=1`, в обычной сборке
 * блок не выполняется и демо-данные не попадают в бандл.
 */
export function installDevHooks(): void {
  if (!showDevTools()) return

  void import('@/db/demo').then((demo) => {
    const target = window as unknown as {
      __seedDemo?: () => Promise<void>
      __clearAll?: () => Promise<void>
    }
    target.__seedDemo = async () => {
      await demo.seedDemoData()
    }
    target.__clearAll = async () => {
      await demo.clearAllData()
    }
  })
}
