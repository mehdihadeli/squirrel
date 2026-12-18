import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pages, repositoryUrl, sectionTitles, siteDescription, siteTitle, siteUrl, sidebarGroups } from './config.mjs'
import { writeAiAssets } from './ai-assets.mjs'

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const contentRoot = path.join(docsRoot, 'content')
const ignoredDirectories = new Set(['node_modules', 'content', 'site', 'app', 'public', '.next', 'out', '.vitepress'])

async function collectMarkdown(directory, relativeDirectory = '') {
  const entries = await readdir(path.join(directory, relativeDirectory), { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name) && !entry.name.startsWith('.')) {
        files.push(...(await collectMarkdown(directory, relativePath)))
      }
    } else if (entry.name.endsWith('.md')) {
      files.push(relativePath.split(path.sep).join('/'))
    }
  }
  return files
}

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
}

function frontmatterValue(markdown, key) {
  const block = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)
  const line = block?.[1].match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))
  return line ? line[1].trim().replace(/^(["'])(.*)\1$/, '$2') : undefined
}

// Fallback when a page has no description: first prose paragraph, flattened to plain text.
function firstParagraph(body) {
  const paragraph = body
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .find((block) => block && !/^(#|```|\||>|[-*]\s|\d+\.\s|<)/.test(block))
  if (!paragraph) return undefined
  const text = paragraph
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
  return text.length > 220 ? `${text.slice(0, 217).trimEnd()}...` : text
}

function firstHeading(body) {
  const match = body.match(/^#\s+(.+)$/m)
  return match ? match[1].trim() : undefined
}

const titleCase = (value) => value.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

const nextStepBullet = /^- \[([^\]]+)\]\((\/[^)\s]+)\)(.*)$/

function cardDescription(rest) {
  const text = rest
    .trim()
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .replace(/\.$/, '')
    .replace(/^[:\u2013\u2014-]\s*/, '')
    .replace(/^to\s+/i, '')
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : undefined
}

const alertTypes = { NOTE: 'info', TIP: 'default', IMPORTANT: 'important', WARNING: 'warning', CAUTION: 'error' }

// Nextra does not render GitHub alert blockquotes, so they become Callout components.
function alertsToCallouts(body) {
  const lines = body.split(/\r?\n/)
  const out = []
  let inFence = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    const alert = inFence ? null : line.match(/^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/)
    if (!alert) {
      out.push(line)
      continue
    }
    const content = []
    while (index + 1 < lines.length && lines[index + 1].startsWith('>')) {
      index += 1
      content.push(lines[index].replace(/^> ?/, ''))
    }
    out.push(`<Callout type="${alertTypes[alert[1]]}">`, '', ...content, '', '</Callout>')
  }
  return out.join('\n')
}

const toMdx = (body) => alertsToCallouts(nextStepsToCards(body))

// Renders a '## Next steps' list of internal links as link cards. Lists with other shapes stay as lists.
function nextStepsToCards(body) {
  return body.replace(/^## Next steps[ \t]*\r?\n\r?\n((?:- .*(?:\r?\n|$))+)/m, (whole, list) => {
    const items = list.trimEnd().split(/\r?\n/).map((line) => line.match(nextStepBullet))
    if (items.some((item) => !item)) return whole
    const cards = items.map(([, title, href, rest]) => {
      const desc = cardDescription(rest)
      const descProp = desc ? ` desc={${JSON.stringify(desc)}}` : ''
      return `  <LinkCard title={${JSON.stringify(title)}} href={${JSON.stringify(href)}}${descProp} />`
    })
    return `## Next steps\n\n<LinkCards>\n${cards.join('\n')}\n</LinkCards>\n`
  })
}

// Overview is a full-width landing page: no sidebar, TOC, breadcrumb or pagination.
const landingTheme = {
  layout: 'full',
  sidebar: false,
  toc: false,
  breadcrumb: false,
  pagination: false,
  timestamp: false,
  copyPage: false
}

const available = await collectMarkdown(docsRoot)
const listed = new Set(pages.map((page) => page.source))
for (const page of pages) {
  if (!available.includes(page.source)) {
    throw new Error(`Configured page does not exist: docs/${page.source}`)
  }
}
const ordered = [...pages, ...available.filter((file) => !listed.has(file)).sort().map((source) => ({ source }))]

// A folder holding only an index page is emitted as a flat page; the URL is unchanged.
const routeOf = (source) => source.replace(/\.md$/, '')
const allRoutes = ordered.map((page) => routeOf(page.source))
const outputRoute = (route) => {
  if (!route.endsWith('/index')) return route
  const folder = route.slice(0, -'/index'.length)
  return allRoutes.some((other) => other !== route && other.startsWith(`${folder}/`)) ? route : folder
}

await rm(contentRoot, { recursive: true, force: true })
await mkdir(contentRoot, { recursive: true })

// meta: directory -> Map(key -> meta value), preserving reading order.
const metas = new Map()
const addMeta = (directory, key, value) => {
  if (!metas.has(directory)) metas.set(directory, new Map())
  const entries = metas.get(directory)
  if (!entries.has(key)) entries.set(key, value)
}

const aiEntries = []
let currentGroup = 'Overview'
let currentTop = ''

for (const page of ordered) {
  const markdown = await readFile(path.join(docsRoot, page.source), 'utf8')
  const body = stripFrontmatter(markdown)
  const title = page.title ?? frontmatterValue(markdown, 'title') ?? firstHeading(body) ?? titleCase(path.basename(page.source, '.md'))
  const description = frontmatterValue(markdown, 'description') ?? firstParagraph(body)
  const route = outputRoute(routeOf(page.source))
  const output = path.join(contentRoot, `${route}.mdx`)

  const topLevel = route.split('/')[0]
  if (topLevel !== currentTop) {
    currentTop = topLevel
    currentGroup = sectionTitles[topLevel] ?? titleCase(topLevel)
  }
  if (route !== 'index') {
    const key = Object.keys(sidebarGroups)
      .filter((candidate) => route === candidate || route.startsWith(`${candidate}/`))
      .sort((a, b) => b.length - a.length)[0]
    const heading = key ? sidebarGroups[key] : undefined
    if (heading) currentGroup = `${sectionTitles[topLevel] ?? titleCase(topLevel)}: ${heading}`
  }
  aiEntries.push({ route, title, description, body, group: route === 'index' ? 'Overview' : currentGroup })

  const frontmatter = [`title: ${JSON.stringify(title)}`]
  if (description) frontmatter.push(`description: ${JSON.stringify(description)}`)
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `---\n${frontmatter.join('\n')}\n---\n\n${toMdx(body).trimStart()}`)

  const segments = route.split('/')
  segments.forEach((segment, index) => {
    const directory = segments.slice(0, index).join('/')
    const isLeaf = index === segments.length - 1
    const group = sidebarGroups[segments.slice(0, index + 1).join('/')]
    if (group) addMeta(directory, `---${group}`, { type: 'separator', title: group })
    if (isLeaf) {
      const value = route === 'index' ? { title, display: 'hidden', theme: landingTheme } : title
      addMeta(directory, segment, value)
    } else {
      const sectionTitle = sectionTitles[segment] ?? titleCase(segment)
      addMeta(directory, segment, index === 0 ? { title: sectionTitle, type: 'page' } : sectionTitle)
    }
  })
}

for (const [directory, entries] of metas) {
  const meta = Object.fromEntries(entries)
  const target = path.join(contentRoot, directory, '_meta.js')
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, `export default ${JSON.stringify(meta, null, 2)}\n`)
}

await writeAiAssets({
  publicRoot: path.join(docsRoot, 'public'),
  siteUrl,
  siteTitle,
  siteDescription,
  repositoryUrl,
  entries: aiEntries
})

console.log(`Generated ${ordered.length} pages into content/ and AI assets (llms.txt, llms-full.txt, *.md) into public/`)
