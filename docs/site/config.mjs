export const siteTitle = 'Squirrel'
export const siteDescription = 'Reusable .NET building blocks for cloud-native applications.'
export const repositoryUrl = 'https://github.com/mehdihadeli/squirrel'

/**
 * Public origin plus base path, without a trailing slash. Used for absolute links in llms.txt,
 * the raw Markdown pages and the sitemap. Override with DOCS_SITE_URL for custom domains.
 */
export const siteUrl = (
  process.env.DOCS_SITE_URL
  ?? (process.env.GITHUB_REPOSITORY
    ? `https://${process.env.GITHUB_REPOSITORY.split('/')[0].toLowerCase()}.github.io/${process.env.GITHUB_REPOSITORY.split('/')[1]}`
    : 'https://mehdihadeli.github.io/Squirrel')
).replace(/\/$/, '')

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
  'guide/concepts': 'Concepts',
  'guide/modules/abstractions': 'Foundations',
  'guide/modules/web': 'Platform',
  'guide/modules/wolverine': 'Messaging and persistence',
  'guide/modules/opentelemetry': 'Observability and infrastructure',
  'guide/reference': 'Reference',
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
  { source: 'guide/configuration.md', title: 'Configuration' },
  { source: 'guide/packages.md', title: 'Packages' },
  { source: 'guide/development.md', title: 'Development' },
  { source: 'guide/versioning.md', title: 'Versioning and releases' },
  { source: 'guide/concepts/cqrs-and-pipeline.md', title: 'CQRS and the pipeline' },
  { source: 'guide/concepts/events-and-messaging.md', title: 'Events and messaging' },
  { source: 'guide/concepts/persistence-patterns.md', title: 'Persistence patterns' },
  { source: 'guide/concepts/event-sourcing.md', title: 'Event sourcing' },
  { source: 'guide/concepts/observability.md', title: 'Observability' },
  { source: 'guide/concepts/modular-composition.md', title: 'Modular composition' },
  { source: 'guide/modules/abstractions/index.md', title: 'Abstractions' },
  { source: 'guide/modules/abstractions/interfaces.md', title: 'Interface reference' },
  { source: 'guide/modules/core/index.md', title: 'Core' },
  { source: 'guide/modules/core/domain-modeling.md', title: 'Domain modeling' },
  { source: 'guide/modules/core/commands-and-queries.md', title: 'Commands and queries' },
  { source: 'guide/modules/core/events.md', title: 'Events' },
  { source: 'guide/modules/core/messaging.md', title: 'Messaging' },
  { source: 'guide/modules/core/persistence.md', title: 'Persistence' },
  { source: 'guide/modules/core/event-sourcing.md', title: 'Event sourcing support' },
  { source: 'guide/modules/core/exceptions.md', title: 'Exceptions' },
  { source: 'guide/modules/core/diagnostics.md', title: 'Diagnostics' },
  { source: 'guide/modules/core/utilities.md', title: 'Utilities' },
  { source: 'guide/modules/web/index.md', title: 'Web' },
  { source: 'guide/modules/web/endpoints.md', title: 'Endpoints' },
  { source: 'guide/modules/web/exception-handling.md', title: 'Exception handling' },
  { source: 'guide/modules/web/http-pipeline.md', title: 'HTTP pipeline' },
  { source: 'guide/modules/web/modules.md', title: 'Modules' },
  { source: 'guide/modules/security/index.md', title: 'Security' },
  { source: 'guide/modules/security/jwt.md', title: 'JWT authentication' },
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
  { source: 'guide/modules/caching/configuration.md', title: 'Caching configuration' },
  { source: 'guide/modules/caching/query-caching.md', title: 'Query caching' },
  { source: 'guide/modules/caching/invalidation.md', title: 'Invalidation' },
  { source: 'guide/modules/caching/redis-pubsub.md', title: 'Redis pub/sub' },
  { source: 'guide/modules/caching-azure-redis/index.md', title: 'Azure Redis caching' },
  { source: 'guide/modules/serialization/index.md', title: 'Serialization' },
  { source: 'guide/modules/aspire-integrations/index.md', title: 'Aspire integrations' },
  { source: 'guide/reference/troubleshooting.md', title: 'Troubleshooting' },
  { source: 'guide/reference/glossary.md', title: 'Glossary' },
  { source: 'guide/reference/using-with-ai.md', title: 'Using these docs with AI tools' },
  { source: 'tutorials/index.md', title: 'Overview' },
  { source: 'tutorials/first-service.md', title: 'Build your first service' },
  { source: 'tutorials/query-caching.md', title: 'Cache a query' },
  { source: 'tutorials/efcore-postgres.md', title: 'Store data with EF Core and PostgreSQL' },
  { source: 'tutorials/local-messaging.md', title: 'Handle events locally' },
  { source: 'tutorials/observability.md', title: 'Add observability' }
]

export const basePath = process.env.GITHUB_ACTIONS
  ? `/${process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'Squirrel'}`
  : ''
