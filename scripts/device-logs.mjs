/**
 * Чтение логов приложения с телефона через adb.
 *
 *   npm run logs                 — последние 400 строк по процессу «Сдачи»
 *   npm run logs -- --wait 120   — подождать подключения телефона до 2 минут
 *   npm run logs -- --duration 90 — писать лог 90 секунд (для воспроизведения)
 *   npm run logs -- --clear      — очистить лог перед сбором
 *
 * Логи складываются в .tools/logs/device-<время>.log
 */
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const APP_ID = 'ru.anton.sdacha'
const TAGS = ['Capacitor/Console', 'Capacitor', 'chromium', 'Fns', 'AndroidRuntime']

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

function findAdb() {
  const candidates = [
    process.env.ADB_PATH,
    'adb',
    path.join(os.homedir(), 'platform-tools', 'adb.exe'),
    path.join(os.homedir(), 'platform-tools', 'adb'),
    'C:/Android/platform-tools/adb.exe',
  ].filter(Boolean)

  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['version'], { stdio: 'ignore' })
      return candidate
    } catch {
      // пробуем следующий
    }
  }
  return null
}

const adb = findAdb()
if (!adb) {
  console.error('Не нашёл adb. Установи platform-tools или укажи ADB_PATH.')
  process.exit(1)
}

function devices() {
  const output = execFileSync(adb, ['devices'], { encoding: 'utf8' })
  return output
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('*'))
    .map((line) => {
      const [serial, state] = line.split(/\s+/)
      return { serial, state }
    })
}

const waitSeconds = Number(value('wait', '0'))
let device = devices().find((item) => item.state === 'device')

if (!device && waitSeconds > 0) {
  console.log(`Ждём телефон (до ${waitSeconds} с)… Подключи кабель и подтверди «Разрешить отладку».`)
  const started = Date.now()
  while (!device && Date.now() - started < waitSeconds * 1000) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    device = devices().find((item) => item.state === 'device')
  }
}

const any = devices()
if (any.length > 0 && !device) {
  console.error(`Телефон найден, но не авторизован: ${any.map((item) => `${item.serial} (${item.state})`).join(', ')}`)
  console.error('Разблокируй телефон и подтверди диалог «Разрешить отладку по USB».')
  process.exit(1)
}

if (!device) {
  console.error('Телефон не подключён. Включи «Отладку по USB» и подключи кабель.')
  process.exit(1)
}

console.log(`Устройство: ${device.serial}`)

/* Проверяем, что приложение установлено и запущено */
const packages = execFileSync(adb, ['shell', 'pm', 'list', 'packages', APP_ID], { encoding: 'utf8' })
if (!packages.includes(APP_ID)) {
  console.error(`Приложение ${APP_ID} не установлено на телефоне.`)
  process.exit(1)
}

if (flag('clear')) {
  execFileSync(adb, ['logcat', '-c'])
  console.log('Лог очищен')
}

execFileSync(adb, ['shell', 'monkey', '-p', APP_ID, '-c', 'android.intent.category.LAUNCHER', '1'], {
  stdio: 'ignore',
})
await new Promise((resolve) => setTimeout(resolve, 1500))

const pidOutput = execFileSync(adb, ['shell', 'pidof', APP_ID], { encoding: 'utf8' }).trim()
const pid = pidOutput.split(/\s+/)[0]
if (!pid) {
  console.error('Процесс приложения не запустился. Открой «Сдачу» вручную и повтори.')
  process.exit(1)
}
console.log(`PID: ${pid}`)

const duration = Number(value('duration', '0'))
const logsDir = path.join('.tools', 'logs')
fs.mkdirSync(logsDir, { recursive: true })
const file = path.join(logsDir, `device-${new Date().toISOString().replace(/[:.]/g, '-')}.log`)

const filter = TAGS.map((tag) => `${tag}:V`).join(' ') + ' *:S'
const logcatArgs = ['logcat', '-v', 'time', '--pid', pid, filter]

let output = ''
if (duration > 0) {
  console.log(`Пишем лог ${duration} секунд… (в это время воспроизведи проблему)`)
  const result = spawnSync(adb, [...logcatArgs, '-d'], { encoding: 'utf8' })
  output = result.stdout ?? ''
  const until = Date.now() + duration * 1000
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 3000))
    const chunk = spawnSync(adb, [...logcatArgs, '-d'], { encoding: 'utf8' }).stdout ?? ''
    output = chunk
  }
} else {
  const result = spawnSync(adb, [...logcatArgs, '-d', '-t', '400'], { encoding: 'utf8' })
  output = result.stdout ?? ''
}

fs.writeFileSync(file, output, 'utf8')
const lines = output.split('\n').filter(Boolean)
console.log(`\nПоследние строки (${lines.length} всего):`)
console.log(lines.slice(-60).join('\n'))
console.log(`\nФайл: ${file}`)
