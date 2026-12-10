/**
 * Сборка подписанного APK для установки на телефон.
 *
 *   npm run apk           — release-сборка (подписана ключом из android/keystore.properties)
 *   npm run apk -- --debug — debug-сборка (подпись debug-ключом машины)
 *
 * Результат: release/sdacha-<версия>.apk
 *
 * Обновление «поверх» установленного приложения работает, если:
 *   1) applicationId не менялся (ru.anton.sdacha);
 *   2) APK подписан тем же ключом (.keys/sdacha.jks);
 *   3) versionCode больше, чем у установленной версии (растёт с package.json version).
 */
import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const debug = process.argv.includes('--debug')
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))

function run(command, cwd = process.cwd()) {
  console.log(`\n$ ${command}`)
  execSync(command, { cwd, stdio: 'inherit', env: process.env })
}

const javaHome = path.resolve('.tools/jdk21')
const androidHome = path.resolve('.tools/android-sdk')
if (!fs.existsSync(javaHome)) {
  console.error('Нет JDK 21: ожидался .tools/jdk21 (см. docs/APK.md)')
  process.exit(1)
}
if (!fs.existsSync(androidHome)) {
  console.error('Нет Android SDK: ожидался .tools/android-sdk (см. docs/APK.md)')
  process.exit(1)
}
process.env.JAVA_HOME = javaHome
process.env.ANDROID_HOME = androidHome
process.env.ANDROID_SDK_ROOT = androidHome
process.env.PATH = `${path.join(javaHome, 'bin')};${path.join(androidHome, 'platform-tools')};${process.env.PATH}`

/* 1. Веб-сборка + версия + синхронизация в Android */
run('npm run build')
run('node scripts/set-android-version.mjs')
run('npx cap sync android')

/* 2. Gradle */
const variant = debug ? 'assembleDebug' : 'assembleRelease'
run(`.\\gradlew.bat ${variant} --no-daemon`, path.resolve('android'))

/* 3. Кладём APK рядом, с понятным именем */
const source = path.join(
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  debug ? 'debug' : 'release',
  debug ? 'app-debug.apk' : 'app-release.apk',
)
if (!fs.existsSync(source)) {
  console.error(`APK не найден: ${source}`)
  process.exit(1)
}

fs.mkdirSync('release', { recursive: true })
const versionName = process.env.ANDROID_VERSION_NAME ?? pkg.version
const target = path.join('release', `sdacha-${versionName}${debug ? '-debug' : ''}.apk`)
fs.copyFileSync(source, target)
const sizeMb = (fs.statSync(target).size / 1024 / 1024).toFixed(1)

/* Контрольная сумма рядом с APK: приложение проверяет её перед установкой */
const apkName = path.basename(target)
const hash = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex')
const checksumFile = `${target}.sha256`
fs.writeFileSync(checksumFile, `${hash}  ${apkName}\n`, 'utf8')

console.log(`\nГотово: ${target} (${sizeMb} МБ, versionName ${versionName})`)
console.log(`SHA-256: ${hash}`)
console.log(`Сумма: ${checksumFile}`)
