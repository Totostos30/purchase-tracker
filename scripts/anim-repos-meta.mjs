/** Собирает метрики GitHub по списку репозиториев в JSON. */
import fs from 'node:fs'

const repos = [
  'iart-ai/web-animation-skills',
  'emilkowalski/skills',
  'NiazMorshed2007/reanimate',
  'Limonchik-D/motion-workbench',
  'frankxai/awesome-motion-design-agent-skills',
  'freshtechbro/claudedesignskills',
  'artemnovitckii/claude-animation-skills',
]

const out = []
for (const repo of repos) {
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: { 'User-Agent': 'dsh-agent', Accept: 'application/vnd.github+json' },
    })
    if (!response.ok) {
      out.push({ repo, error: `HTTP ${response.status}` })
      continue
    }
    const data = await response.json()
    out.push({
      repo,
      stars: data.stargazers_count,
      forks: data.forks_count,
      pushed: String(data.pushed_at).slice(0, 10),
      created: String(data.created_at).slice(0, 10),
      language: data.language,
      license: data.license?.spdx_id ?? null,
      sizeKb: data.size,
      description: data.description,
      archived: data.archived,
      topics: data.topics,
    })
  } catch (error) {
    out.push({ repo, error: String(error) })
  }
}

fs.writeFileSync('docs/animations-repos.json', JSON.stringify(out, null, 2), 'utf8')
for (const item of out) {
  if (item.error) {
    console.log(`${item.repo.padEnd(46)} ОШИБКА ${item.error}`)
    continue
  }
  console.log(
    `${item.repo.padEnd(46)} ★${String(item.stars).padEnd(6)} ` +
      `обновлён ${item.pushed}  ${String(item.created)}  ${String(item.language).padEnd(10)} ` +
      `${String(item.license).padEnd(10)} ${item.sizeKb} КБ`,
  )
  console.log(`   ${item.description ?? ''}`)
}
