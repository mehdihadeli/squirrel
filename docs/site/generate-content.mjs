import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pages, sectionTitles, sidebarGroups } from './config.mjs'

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

function firstHeading(body) {
  const match = body.match(/^#\s+(.+)$/m)
  return match ? match[1].trim() : undefined
}

const titleCase = (value) => value.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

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

for (const page of ordered) {
  const markdown = await readFile(path.join(docsRoot, page.source), 'utf8')
  const body = stripFrontmatter(markdown)
  const title = page.title ?? firstHeading(body) ?? titleCase(path.basename(page.source, '.md'))
  const route = outputRoute(routeOf(page.source))
  const output = path.join(contentRoot, `${route}.mdx`)

  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `---\ntitle: ${JSON.stringify(title)}\n---\n\n${body.trimStart()}`)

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

console.log(`Generated ${ordered.length} pages into content/`)
