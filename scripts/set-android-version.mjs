/**
 * Синхронизирует версию Android-приложения с package.json.
 *
 * versionCode обязан расти с каждым релизом — иначе Android откажется
 * устанавливать APK поверх предыдущего. Считаем его как major*10000 + minor*100 + patch:
 *   1.0.0  → 10000
 *   1.0.1  → 10001
 *   1.2.3  → 10203
 */
import fs from 'node:fs'
import path from 'node:path'

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const [major = 1, minor = 0, patch = 0] = String(pkg.version)
  .split('.')
  .map((part) => Number.parseInt(part, 10) || 0)

const versionCode = Number(process.env.ANDROID_VERSION_CODE ?? major * 10_000 + minor * 100 + patch)
const versionName = process.env.ANDROID_VERSION_NAME ?? pkg.version
const file = path.join('android', 'version.properties')
const body = `# Сгенерировано scripts/set-android-version.mjs — не править вручную\nversionName=${versionName}\nversionCode=${versionCode}\n`

fs.writeFileSync(file, body, 'utf8')
console.log(`Android: versionName=${versionName}, versionCode=${versionCode}`)
