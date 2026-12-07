/** Разбирает содержимое репозиториев: сколько скиллов, какие, есть ли примеры и ассеты. */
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

const summary = []

for (const repo of repos) {
  try {
    const meta = await (await fetch(`https://api.github.com/repos/${repo}`, { headers: { 'User-Agent': 'dsh-agent' } })).json()
    const branch = meta.default_branch ?? 'main'
    const tree = await (
      await fetch(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`, {
        headers: { 'User-Agent': 'dsh-agent' },
      })
    ).json()

    const files = (tree.tree ?? []).map((node) => node.path)
    const skills = files.filter((file) => /(^|\/)SKILL\.md$/i.test(file))
    const skillDirs = skills.map((file) => file.replace(/\/?SKILL\.md$/i, '') || '(root)')
    const readme = files.find((file) => /^readme\.md$/i.test(file))

    let readmeText = ''
    if (readme) {
      const raw = await fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${readme}`, {
        headers: { 'User-Agent': 'dsh-agent' },
      })
      readmeText = (await raw.text()).slice(0, 4000)
    }

    const counts = {
      total: files.length,
      markdown: files.filter((file) => file.endsWith('.md')).length,
      examples: files.filter((file) => /(examples?|demo)/i.test(file)).length,
      code: files.filter((file) => /\.(ts|tsx|js|jsx|py|html|css)$/i.test(file)).length,
      assets: files.filter((file) => /\.(png|jpg|jpeg|gif|webp|mp4|webm|svg|lottie|riv)$/i.test(file)).length,
    }

    summary.push({ repo, stars: meta.stargazers_count, skills: skillDirs.slice(0, 40), skillCount: skillDirs.length, counts, readme: readmeText })
    console.log(`\n=== ${repo} ★${meta.stargazers_count} · файлов ${counts.total} · SKILL.md ${skillDirs.length}`)
    console.log(`   md ${counts.markdown} · код ${counts.code} · примеры ${counts.examples} · ассеты ${counts.assets}`)
    console.log(`   скиллы: ${skillDirs.slice(0, 12).join(', ')}${skillDirs.length > 12 ? ` …ещё ${skillDirs.length - 12}` : ''}`)
  } catch (error) {
    console.log(`\n=== ${repo} — ошибка: ${String(error)}`)
  }
}

fs.writeFileSync('docs/animations-repos-detail.json', JSON.stringify(summary, null, 2), 'utf8')
console.log('\nдетали: docs/animations-repos-detail.json')
