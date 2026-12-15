export const siteTitle = 'Squirrel'
export const siteDescription = 'Reusable .NET building blocks for cloud-native applications.'
export const repositoryUrl = 'https://github.com/mehdihadeli/squirrel'

/**
 * Top-level sections shown in the navbar, keyed by folder name under docs/.
 */
export const sectionTitles = {
  guide: 'Guide',
  tutorials: 'Tutorials'
}

/**
 * Sidebar group headings, keyed by the route of the first entry in each group.
 * A heading is emitted immediately before that entry in its folder's sidebar.
 */
export const sidebarGroups = {
  'guide/quickstart': 'Getting started',
  'guide/modules/abstractions': 'Foundations',
  'guide/modules/web': 'Platform',
  'guide/modules/wolverine': 'Messaging and persistence',
  'guide/modules/opentelemetry': 'Observability and infrastructure',
  'tutorials/first-service': 'Start here',
  'tutorials/query-caching': 'Go further'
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
  { source: 'guide/packages.md', title: 'Packages' },
  { source: 'guide/modules/abstractions/index.md', title: 'Abstractions' },
  { source: 'guide/modules/core/index.md', title: 'Core' },
  { source: 'guide/modules/web/index.md', title: 'Web' },
  { source: 'guide/modules/security/index.md', title: 'Security' },
  { source: 'guide/modules/health-check/index.md', title: 'Health checks' },
  { source: 'guide/modules/resiliency/index.md', title: 'Resiliency' },
  { source: 'guide/modules/email/index.md', title: 'Email' },
  { source: 'guide/modules/validation/index.md', title: 'Validation' },
  { source: 'guide/modules/wolverine/index.md', title: 'Wolverine' },
  { source: 'guide/modules/wolverine-inmemory/index.md', title: 'Wolverine InMemory' },
  { source: 'guide/modules/persistence-efcore-postgres/index.md', title: 'EF Core PostgreSQL' },
  { source: 'guide/modules/persistence-efcore-azure-postgres/index.md', title: 'Azure PostgreSQL' },
  { source: 'guide/modules/persistence-efcore-azure-cosmosdb/index.md', title: 'Azure Cosmos DB' },
  { source: 'guide/modules/persistence-mongo/index.md', title: 'MongoDB' },
  { source: 'guide/modules/persistence-marten/index.md', title: 'Marten' },
  { source: 'guide/modules/persistence-eventstoredb/index.md', title: 'EventStoreDB' },
  { source: 'guide/modules/opentelemetry/index.md', title: 'OpenTelemetry' },
  { source: 'guide/modules/openapi/index.md', title: 'OpenAPI' },
  { source: 'guide/modules/serilog-logging/index.md', title: 'Serilog logging' },
  { source: 'guide/modules/caching/index.md', title: 'Caching' },
  { source: 'guide/modules/caching/configuration.md', title: 'Configuration' },
  { source: 'guide/modules/caching/query-caching.md', title: 'Query caching' },
  { source: 'guide/modules/caching/invalidation.md', title: 'Invalidation' },
  { source: 'guide/modules/caching/redis-pubsub.md', title: 'Redis pub/sub' },
  { source: 'guide/modules/caching-azure-redis/index.md', title: 'Azure Redis caching' },
  { source: 'guide/modules/serialization/index.md', title: 'Serialization' },
  { source: 'guide/modules/aspire-integrations/index.md', title: 'Aspire integrations' },
  { source: 'tutorials/index.md', title: 'Overview' },
  { source: 'tutorials/first-service.md', title: 'Build your first service' },
  { source: 'tutorials/query-caching.md', title: 'Cache a query' },
  { source: 'tutorials/local-messaging.md', title: 'Handle events locally' }
]

export const basePath = process.env.GITHUB_ACTIONS
  ? `/${process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'Squirrel'}`
  : ''
