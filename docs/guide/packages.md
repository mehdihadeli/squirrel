# Packages

Squirrel publishes the foundation package `Squirrel.CoreKit` and a coordinated `Squirrel.*` NuGet family. Install only the packages needed by each service; package registrations are designed to compose through `IHostApplicationBuilder` and `IServiceCollection`.

## Foundations

| Package | Purpose | Details |
| --- | --- | --- |
| `Squirrel.Abstractions` | Shared contracts for commands, queries, events, persistence, paging, and modules. | [Read the module guide](/guide/modules/abstractions) |
| `Squirrel.CoreKit` | Core buses, domain services, options, exceptions, and common extensions. | [Read the module guide](/guide/modules/core) |

## Platform

| Package                      | Purpose                                                                          | Details                                                |
| ---------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `Squirrel.Web`         | CORS, compression, versioning, rate limiting, problem details, and minimal APIs. | [Read the module guide](/guide/modules/web)          |
| `Squirrel.Security`    | JWT and API-key authentication helpers.                                          | [Read the module guide](/guide/modules/security)     |
| `Squirrel.HealthCheck` | Default liveness and readiness health checks.                                    | [Read the module guide](/guide/modules/health-check) |
| `Squirrel.Resiliency`  | Service discovery and HTTP resilience defaults.                                  | [Read the module guide](/guide/modules/resiliency)   |
| `Squirrel.Email`       | Email delivery abstraction and provider integration.                             | [Read the module guide](/guide/modules/email)        |

## Messaging and persistence

| Package                                           | Purpose                                                                  | Details                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `Squirrel.Integration.Wolverine`            | Wolverine and RabbitMQ event bus integration.                            | [Read the module guide](/guide/modules/wolverine)                         |
| `Squirrel.Integration.Wolverine.InMemory`   | In-process Wolverine event bus and local queues, with optional PostgreSQL durability. | [Read the module guide](/guide/modules/wolverine-inmemory)                         |
| `Squirrel.Persistence.EfCore.Postgres`      | PostgreSQL EF Core context, repositories, unit of work, and migrations.  | [Read the module guide](/guide/modules/persistence-efcore-postgres)       |
| `Squirrel.Persistence.EfCore.AzurePostgres` | Azure PostgreSQL package area.                                           | [Read the module guide](/guide/modules/persistence-efcore-azure-postgres) |
| `Squirrel.Persistence.EfCore.AzureCosmosDB` | Azure Cosmos DB persistence package area.                                | [Read the module guide](/guide/modules/persistence-efcore-azure-cosmosdb) |
| `Squirrel.Persistence.Mongo`                | MongoDB context, repositories, unit of work, tracing, and health checks. | [Read the module guide](/guide/modules/persistence-mongo)                 |
| `Squirrel.Persistence.Marten`               | Marten document and event-sourcing integration.                          | [Read the module guide](/guide/modules/persistence-marten)                |
| `Squirrel.Persistence.EventStoreDB`         | EventStoreDB client and event-sourcing integration.                      | [Read the module guide](/guide/modules/persistence-eventstoredb)          |

## Observability and supporting infrastructure

| Package                             | Purpose                                                   | Details                                                       |
| ----------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------- |
| `Squirrel.OpenTelemetry`      | OpenTelemetry traces, metrics, logs, and instrumentation. | [Read the module guide](/guide/modules/opentelemetry)       |
| `Squirrel.OpenApi`            | Swagger, ASP.NET OpenAPI, API versioning, and AsyncAPI.   | [Read the module guide](/guide/modules/openapi)             |
| `Squirrel.SerilogLogging`     | Structured logging and request enrichment.                | [Read the module guide](/guide/modules/serilog-logging)     |
| `Squirrel.Caching`            | Cache abstractions and cache registration.                | [Read the module guide](/guide/modules/caching)             |
| `Squirrel.Caching.AzureRedis` | Azure Redis cache integration.                            | [Read the module guide](/guide/modules/caching-azure-redis) |
| `Squirrel.Serialization`      | MemoryPack serialization registration.                    | [Read the module guide](/guide/modules/serialization)       |
| `Squirrel.Validation`         | FluentValidation assembly scanning.                       | [Read the module guide](/guide/modules/validation)          |
| `Squirrel.AspireIntegrations` | .NET Aspire resources for local infrastructure.           | [Read the module guide](/guide/modules/aspire-integrations) |

All packages target `net10.0` and are versioned together with Nerdbank.GitVersioning.
