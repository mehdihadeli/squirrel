import nextra from 'nextra'

const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'Squirrel'
const basePath = process.env.GITHUB_ACTIONS ? `/${repositoryName}` : ''

/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  agentRules: false,
  images: {
    unoptimized: true
  },
  experimental: {
    agentUpgrade: false
  },
  ...(basePath ? { basePath } : {})
}

const withNextra = nextra({
  mdxOptions: {
    rehypePrettyCodeOptions: {
      theme: { light: 'dracula', dark: 'dracula' }
    }
  }
})

export default withNextra(nextConfig)
