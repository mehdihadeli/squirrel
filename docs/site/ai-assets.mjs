import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Writes the machine-readable copy of the documentation into public/ so it ships with the static
 * export: llms.txt (index), llms-full.txt (everything), one raw .md file per page, sitemap.xml and
 * robots.txt. Everything written here is generated and git-ignored.
 *
 * Markdown URL rule: the HTML page URL without its trailing slash plus ".md"
 * (/guide/modules/web/ -> /guide/modules/web.md, / -> /index.md).
 */

const generatedRoots = ['guide', 'tutorials']
const generatedFiles = ['index.md', 'llms.txt', 'llms-full.txt', 'sitemap.xml', 'robots.txt']

const escapeXml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const urlPathOf = (route) => (route === 'index' ? '' : route.replace(/\/index$/, ''))
const markdownPathOf = (urlPath) => (urlPath ? `${urlPath}.md` : 'index.md')

function absolutizeLinks(body, siteUrl, knownPaths) {
  return body.replace(/\]\((\/[^)\s#]*)(#[^)\s]*)?\)/g, (match, linkPath, hash = '') => {
    const normalized = linkPath.replace(/\/$/, '')
    if (/\.[a-z0-9]+$/i.test(normalized)) return `](${siteUrl}${linkPath}${hash})`
    return knownPaths.has(normalized)
      ? `](${siteUrl}/${markdownPathOf(normalized.slice(1))}${hash})`
      : `](${siteUrl}${linkPath}${hash})`
  })
}

export async function writeAiAssets({ publicRoot, siteUrl, siteTitle, siteDescription, repositoryUrl, entries }) {
  for (const root of generatedRoots) await rm(path.join(publicRoot, root), { recursive: true, force: true })
  for (const file of generatedFiles) await rm(path.join(publicRoot, file), { force: true })

  const knownPaths = new Set(entries.map((entry) => `/${urlPathOf(entry.route)}`.replace(/\/$/, '')))
  knownPaths.delete('')

  const pages = entries.map((entry) => {
    const urlPath = urlPathOf(entry.route)
    const htmlUrl = urlPath ? `${siteUrl}/${urlPath}/` : `${siteUrl}/`
    const markdownUrl = `${siteUrl}/${markdownPathOf(urlPath)}`
    const body = absolutizeLinks(entry.body.trim(), siteUrl, knownPaths)
    return { ...entry, htmlUrl, markdownUrl, markdownPath: markdownPathOf(urlPath), markdown: body }
  })

  for (const page of pages) {
    const target = path.join(publicRoot, page.markdownPath)
    await mkdir(path.dirname(target), { recursive: true })
    const header = `<!-- Source: ${page.htmlUrl} -->\n\n`
    await writeFile(target, `${header}${page.markdown}\n`)
  }

  const sections = []
  for (const page of pages) {
    const name = page.group ?? 'Docs'
    let section = sections.find((candidate) => candidate.name === name)
    if (!section) sections.push((section = { name, pages: [] }))
    section.pages.push(page)
  }

  const llms = [
    `# ${siteTitle}`,
    '',
    `> ${siteDescription}`,
    '',
    `${siteTitle} is a family of NuGet packages for .NET 10. Each package registers its services through \`IHostApplicationBuilder\` or \`IServiceCollection\` extension methods, and all packages share one version.`,
    '',
    'Every page below is available as plain Markdown. The complete documentation in a single file is at '
      + `[llms-full.txt](${siteUrl}/llms-full.txt). Source code: ${repositoryUrl}`,
    ''
  ]
  for (const section of sections) {
    llms.push(`## ${section.name}`, '')
    for (const page of section.pages) {
      llms.push(`- [${page.title}](${page.markdownUrl})${page.description ? `: ${page.description}` : ''}`)
    }
    llms.push('')
  }
  await writeFile(path.join(publicRoot, 'llms.txt'), `${llms.join('\n').trimEnd()}\n`)

  const full = [`# ${siteTitle} documentation`, '', `> ${siteDescription}`, '']
  for (const page of pages) {
    full.push('---', '', `Source: ${page.htmlUrl}`, `Markdown: ${page.markdownUrl}`, '', page.markdown, '')
  }
  await writeFile(path.join(publicRoot, 'llms-full.txt'), `${full.join('\n').trimEnd()}\n`)

  const urls = pages.map((page) => `  <url><loc>${escapeXml(page.htmlUrl)}</loc></url>`).join('\n')
  await writeFile(
    path.join(publicRoot, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  )

  await writeFile(
    path.join(publicRoot, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n# LLM-friendly index: ${siteUrl}/llms.txt\n`
  )
}
