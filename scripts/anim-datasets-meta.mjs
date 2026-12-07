/** Метрики датасетов анимаций на Hugging Face. */
import fs from 'node:fs'

const datasets = [
  'OmniLottie/MMLottie-2M',
  'LottieGPT/LottieAnimation-660K',
  'LottieGPT/LottieSVG-10M',
  'OmniLottie/MMLottieBench',
  'pubacc/AniMINT',
]

const rows = []
for (const id of datasets) {
  try {
    const response = await fetch(`https://huggingface.co/api/datasets/${id}`, {
      headers: { 'User-Agent': 'dsh-agent' },
    })
    if (!response.ok) {
      rows.push({ id, error: `HTTP ${response.status}` })
      continue
    }
    const data = await response.json()
    const row = {
      id,
      downloads: data.downloads,
      likes: data.likes,
      lastModified: String(data.lastModified ?? '').slice(0, 10),
      license: (data.cardData?.license ?? data.tags?.find((tag) => tag.startsWith('license:')) ?? '—'),
      sizeCategory: data.cardData?.size_category ?? '—',
      tags: (data.tags ?? []).slice(0, 8),
      description: (data.cardData?.pretty_name ?? data.description ?? '').slice(0, 160),
    }
    rows.push(row)
    console.log(
      `${id.padEnd(28)} ↓${String(row.downloads).padEnd(7)} ♥${String(row.likes).padEnd(5)} ` +
        `${row.lastModified}  ${String(row.license).padEnd(12)} ${row.sizeCategory}`,
    )
  } catch (error) {
    rows.push({ id, error: String(error) })
    console.log(`${id} — ошибка ${String(error)}`)
  }
}

fs.writeFileSync('docs/animations-datasets.json', JSON.stringify(rows, null, 2), 'utf8')
console.log('\nданные: docs/animations-datasets.json')
