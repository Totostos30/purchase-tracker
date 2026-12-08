/** Проверяет, что приложение реально увидит обновление из GitHub Releases. */
import { parseRelease } from '../src/lib/updates.ts'

const current = process.argv[2] ?? '1.3.0'

function compare(a, b) {
  const parse = (value) =>
    value
      .replace(/^v/i, '')
      .split(/[.-]/)
      .map((part) => Number.parseInt(part, 10))
      .map((part) => (Number.isFinite(part) ? part : 0))
  const left = parse(a)
  const right = parse(b)
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const first = left[index] ?? 0
    const second = right[index] ?? 0
    if (first !== second) return first - second
  }
  return 0
}

const response = await fetch('https://api.github.com/repos/Totostos30/purchase-tracker/releases/latest', {
  headers: { Accept: 'application/vnd.github+json' },
})
const release = parseRelease(await response.json())

if (!release) {
  console.log('последний релиз без APK — обновлений не будет')
} else if (compare(release.version, current) > 0) {
  console.log(`обновление есть: ${current} → ${release.version}`)
  console.log(`APK: ${release.apkUrl.split('/').pop()} · ${Math.round(release.apkSize / 1024)} КБ`)
} else {
  console.log(`обновлений нет: текущая ${current}, последняя ${release.version}`)
}
