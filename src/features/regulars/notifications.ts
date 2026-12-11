import { LocalNotifications } from '@capacitor/local-notifications'
import { db } from '@/db/db'
import { formatMoney } from '@/lib/money'
import { isNativeApp } from '@/lib/platform'
import { todayISO } from '@/lib/date'
import { NOTIFICATION_HOUR, nextNotificationDate } from '@/features/regulars/notifySchedule'

const CHANNEL_ID = 'regulars'

/** Стабильный числовой id для уведомления: плагин требует integer */
function notificationId(regularId: string): number {
  let hash = 0
  for (let index = 0; index < regularId.length; index += 1) {
    hash = (hash * 31 + regularId.charCodeAt(index)) | 0
  }
  return 10_000 + (Math.abs(hash) % 1_000_000)
}

/**
 * Пересобрать локальные напоминания о регулярных платежах.
 *
 * Без разрешения (и без requestPermission) ничего не делает — приложение
 * не должно спрашивать доступ к уведомлениям при каждом запуске. Когда
 * пользователь создаёт/включает платёж, передаём requestPermission=true.
 */
export async function syncRegularNotifications(requestPermission = false): Promise<void> {
  if (!isNativeApp()) return

  try {
    const regulars = await db.regulars.where('active').equals(1).toArray()

    let permission = await LocalNotifications.checkPermissions()
    if (permission.display !== 'granted') {
      if (!requestPermission) return
      permission = await LocalNotifications.requestPermissions()
    }
    if (permission.display !== 'granted') return

    // У нас только эти уведомления — снимаем старые и планируем заново
    const pending = await LocalNotifications.getPending()
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((notification) => ({ id: notification.id })),
      })
    }

    const today = todayISO()
    const notifications = regulars
      .map((regular) => {
        const date = nextNotificationDate(regular, today)
        if (!date) return null
        const at = new Date(`${date}T${String(NOTIFICATION_HOUR).padStart(2, '0')}:00:00`)
        return {
          id: notificationId(regular.id),
          title: 'Регулярный платёж',
          body: `${regular.title} · ${formatMoney(regular.amountCents)}`,
          schedule: { at, allowWhileIdle: true },
          channelId: CHANNEL_ID,
        }
      })
      .filter((notification): notification is NonNullable<typeof notification> => notification !== null)

    if (notifications.length === 0) return

    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Регулярные платежи',
      description: 'Напоминания о подписках и платежах',
      importance: 4,
      visibility: 1,
      vibration: true,
    })
    await LocalNotifications.schedule({ notifications })
  } catch {
    // Старый WebView/нет разрешения — напоминания просто не появятся
  }
}
