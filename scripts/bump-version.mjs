/**
 * Поднимает версию приложения (и, значит, versionCode для Android).
 *
 *   npm run bump            — патч: 1.0.0 → 1.0.1
 *   npm run bump -- minor   — минор: 1.0.1 → 1.1.0
 *   npm run bump -- major   — мажор: 1.1.0 → 2.0.0
 *
 * versionCode для Android считается автоматически в scripts/set-android-version.mjs:
 * major*10000 + minor*100 + patch. Он обязан расти, иначе Android откажется
 * устанавливать APK поверх установленного приложения.
 */
import fs from 'node:fs'

const kind = process.argv[2] ?? 'patch'
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const [major = 1, minor = 0, patch = 0] = String(pkg.version)
  .split('.')
  .map((part) => Number.parseInt(part, 10) || 0)

let next
if (kind === 'major') next = [major + 1, 0, 0]
else if (kind === 'minor') next = [major, minor + 1, 0]
else if (kind === 'patch') next = [major, minor, patch + 1]
else {
  console.error(`Неизвестный тип версии: ${kind}. Доступно: major | minor | patch`)
  process.exit(1)
}

pkg.version = next.join('.')
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n', 'utf8')
console.log(`Версия: ${pkg.version} → versionCode ${next[0] * 10_000 + next[1] * 100 + next[2]}`)
console.log('Дальше: npm run apk')
