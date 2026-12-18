---
title: Packages
description: Catalog of every Squirrel NuGet package with purpose, registration method, main options and the guide that documents it.
---

# Packages

Squirrel publishes a coordinated family of NuGet packages. Install only what each service needs. All packages target `net10.0` and share one version produced by Nerdbank.GitVersioning (see [Versioning](/guide/versioning)).

> [!IMPORTANT]
> The foundation package is installed as **`Squirrel.CoreKit`**. Its project name, folder and namespaces are `Squirrel.Core`.

## Foundations

| Package | Registration | Purpose | Guide |
| --- | --- | --- | --- |
| `Squirrel.Abstractions` | none | Contracts for commands, queries, events, messages, persistence, paging and modules. | [Abstractions](/guide/modules/abstractions) |
| `Squirrel.CoreKit` | `builder.AddCoreServices()` | Buses, domain model, events, messaging, event sourcing, exceptions, diagnostics. | [Core](/guide/modules/core) |

## Platform

| Package | Registration | Purpose | Guide |
| --- | --- | --- | --- |
| `Squirrel.Web` | `AddCustomProblemDetails`, `AddCustomVersioning`, `AddDefaultCors`, `AddCompression`, `AddCustomRateLimit`, `AddMinimalEndpoints`, `AddModulesServices` | CORS, compression, versioning, rate limiting, problem details, minimal APIs, modules. | [Web](/guide/modules/web) |
| `Squirrel.Security` | `AddCustomJwtAuthentication` | JWT and related security helpers. | [Security](/guide/modules/security) |
| `Squirrel.Validation` | FluentValidation assembly scanning | Validators discovered by assembly scanning. | [Validation](/guide/modules/validation) |
| `Squirrel.OpenApi` | `AddAspnetOpenApi`, `AddSwaggerOpenApi`, `AddAsyncApi` | OpenAPI, Swagger and AsyncAPI. | [OpenAPI](/guide/modules/openapi) |
| `Squirrel.Resiliency` | `AddCustomResiliency` | Service discovery and HTTP resilience defaults. | [Resiliency](/guide/modules/resiliency) |
| `Squirrel.Email` | `AddEmailService` | SMTP (MailKit) and SendGrid sending. | [Email](/guide/modules/email) |

## Messaging

| Package | Registration | Purpose | Guide |
| --- | --- | --- | --- |
| `Squirrel.Integration.Wolverine` | see guide | Wolverine with RabbitMQ for integration events. | [Wolverine](/guide/modules/wolverine) |
| `Squirrel.Integration.Wolverine.InMemory` | see guide | In-process event bus and local queues, optional PostgreSQL durability. | [Wolverine InMemory](/guide/modules/wolverine-inmemory) |

## Persistence

| Package | Registration | Purpose | Guide |
| --- | --- | --- | --- |
| `Squirrel.Persistence.EfCore.Postgres` | see guide | EF Core context, repositories, unit of work, migrations. | [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres) |
| `Squirrel.Persistence.EfCore.AzurePostgres` | placeholder | Azure PostgreSQL package area. | [Azure PostgreSQL](/guide/modules/persistence-efcore-azure-postgres) |
| `Squirrel.Persistence.EfCore.AzureCosmosDB` | placeholder | Azure Cosmos DB package area. | [Azure Cosmos DB](/guide/modules/persistence-efcore-azure-cosmosdb) |
| `Squirrel.Persistence.Mongo` | see guide | MongoDB context and repositories. | [MongoDB](/guide/modules/persistence-mongo) |
| `Squirrel.Persistence.Marten` | see guide | Marten documents and event store. | [Marten](/guide/modules/persistence-marten) |
| `Squirrel.Persistence.EventStoreDB` | `AddEventStoreDb`, `AddEventStoreDbSubscriptionToAll` | EventStoreDB event store and `$all` subscription. | [EventStoreDB](/guide/modules/persistence-eventstoredb) |

## Caching and serialization

| Package | Registration | Purpose | Guide |
| --- | --- | --- | --- |
| `Squirrel.Caching` | `AddCustomCaching` | Query caching, invalidation, Redis pub/sub. | [Caching](/guide/modules/caching) |
| `Squirrel.Caching.AzureRedis` | see guide | Azure Redis cache integration. | [Azure Redis](/guide/modules/caching-azure-redis) |
| `Squirrel.Serialization` | MemoryPack registration | MemoryPack serializers. | [Serialization](/guide/modules/serialization) |

## Observability and operations

| Package | Registration | Purpose | Guide |
| --- | --- | --- | --- |
| `Squirrel.OpenTelemetry` | `AddDefaultOpenTelemetry`, `MapDefaultOpenTelemetry` | Traces, metrics, logs, exporters. | [OpenTelemetry](/guide/modules/opentelemetry) |
| `Squirrel.SerilogLogging` | `AddCustomSerilog` | Serilog sinks and request enrichment. | [Serilog logging](/guide/modules/serilog-logging) |
| `Squirrel.HealthCheck` | `AddDefaultHealthChecks`, `MapDefaultHealthChecks` | Liveness and readiness. | [Health checks](/guide/modules/health-check) |
| `Squirrel.AspireIntegrations` | `AddAspire*` on the AppHost | Containers for local infrastructure. | [Aspire integrations](/guide/modules/aspire-integrations) |

## Dependency picture

```mermaid
flowchart LR
    ABS[Abstractions] --> CORE[CoreKit]
    CORE --> everything[All other Squirrel packages]
```

Adapters reference `Squirrel.CoreKit` (and through it the abstractions). Installing an adapter brings core with it, so you rarely need to add core explicitly.

## Choosing packages

| You are building | Install |
| --- | --- |
| A minimal API | `CoreKit`, `Web`, `HealthCheck`, `OpenTelemetry` |
| An API on PostgreSQL | plus `Persistence.EfCore.Postgres` |
| An event-sourced service | plus `Persistence.Marten` or `Persistence.EventStoreDB` |
| A service that publishes integration events | plus `Integration.Wolverine` |
| A modular monolith | `CoreKit`, `Web`, `Integration.Wolverine.InMemory` |
| An AppHost | `AspireIntegrations` |

## Next steps

- [Quickstart](/guide/quickstart)
- [Architecture](/guide/architecture)
- [Configuration](/guide/configuration)
