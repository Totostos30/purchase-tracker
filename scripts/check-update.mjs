/** Проверяет, что приложение реально увидит обновление из GitHub Releases. */
import { checkForUpdate } from '../src/lib/updates.ts'

const current = process.argv[2] ?? '1.3.0'
const status = await checkForUpdate(current, true)

if (status.kind === 'available') {
  console.log(`обновление есть: ${current} → ${status.release.version}`)
  console.log(`APK: ${status.release.apkUrl} (${Math.round(status.release.apkSize / 1024)} КБ)`)
} else if (status.kind === 'none') {
  console.log(`обновлений нет: текущая ${current}, последняя ${status.latest ?? '—'}`)
} else {
  console.log(`ошибка проверки: ${status.message}`)
}
