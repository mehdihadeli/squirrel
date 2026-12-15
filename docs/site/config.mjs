export const siteTitle = 'Squirrel'
export const siteDescription = 'Reusable .NET building blocks for cloud-native applications.'
export const repositoryUrl = 'https://github.com/mehdihadeli/squirrel'

/**
 * Top-level sections shown in the navbar, keyed by folder name under docs/.
 */
export const sectionTitles = {
  guide: 'Guide',
  reference: 'Reference',
  components: 'Components'
}

/**
 * Explicit reading order and titles. Markdown files under docs/ that are not
 * listed here are appended after these entries, sorted by path.
 * Source paths are relative to docs/ and keep their existing URLs.
 */
export const pages = [
  { source: 'index.md', title: 'Overview' },
  { source: 'guide/quickstart.md', title: 'Quickstart' },
  { source: 'guide/architecture.md', title: 'Architecture' },
  { source: 'guide/development.md', title: 'Development' },
  { source: 'guide/versioning.md', title: 'Versioning and releases' },
  { source: 'reference/packages.md', title: 'Packages' },
  { source: 'components/abstractions.md', title: 'Abstractions' },
  { source: 'components/core.md', title: 'Core' },
  { source: 'components/web.md', title: 'Web' },
  { source: 'components/security.md', title: 'Security' },
  { source: 'components/health-check.md', title: 'Health checks' },
  { source: 'components/resiliency.md', title: 'Resiliency' },
  { source: 'components/email.md', title: 'Email' },
  { source: 'components/validation.md', title: 'Validation' },
  { source: 'components/caching.md', title: 'Caching' },
  { source: 'components/caching-azure-redis.md', title: 'Azure Redis caching' },
  { source: 'components/serialization.md', title: 'Serialization' },
  { source: 'components/wolverine.md', title: 'Wolverine' },
  { source: 'components/wolverine-inmemory.md', title: 'Wolverine InMemory' },
  { source: 'components/persistence-efcore-postgres.md', title: 'EF Core PostgreSQL' },
  { source: 'components/persistence-efcore-azure-postgres.md', title: 'Azure PostgreSQL' },
  { source: 'components/persistence-efcore-azure-cosmosdb.md', title: 'Azure Cosmos DB' },
  { source: 'components/persistence-mongo.md', title: 'MongoDB' },
  { source: 'components/persistence-marten.md', title: 'Marten' },
  { source: 'components/persistence-eventstoredb.md', title: 'EventStoreDB' },
  { source: 'components/resiliency.md', title: 'Resiliency' },
  { source: 'components/opentelemetry.md', title: 'OpenTelemetry' },
  { source: 'components/openapi.md', title: 'OpenAPI' },
  { source: 'components/serilog-logging.md', title: 'Serilog logging' },
  { source: 'components/aspire-integrations.md', title: 'Aspire integrations' }
]

export const basePath = process.env.GITHUB_ACTIONS
  ? `/${process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'Squirrel'}`
  : ''
