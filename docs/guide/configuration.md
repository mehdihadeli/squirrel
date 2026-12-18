---
title: Configuration
description: How Squirrel binds options from configuration sections and environment variables, a key index for every module, layering across environments, and secret handling.
---

# Configuration

Squirrel modules are configured through the standard .NET configuration system (`appsettings.json`, environment variables, user secrets, command line, Azure App Configuration and so on). This page explains the conventions that every module follows, so you can configure any package without reading its code.

## The convention

1. Each module has an options class named `<Something>Options`.
2. Options bind from a configuration section **named after the class**: `HealthCheckOptions`, `CacheOptions`, `MongoOptions`.
3. The options are available as `IOptions<T>` and, for modules using `AddConfigurationOptions`, also as `T` directly (a singleton).
4. Registration methods bind a fresh instance **starting from the class defaults**, so keys you omit keep their default value.

```json
{
  "HealthCheckOptions": {
    "RequestTimeoutSecond": 2
  }
}
```

```mermaid
flowchart LR
    A[appsettings.json] --> M[IConfiguration]
    B[appsettings.Environment.json] --> M
    C[User secrets - development] --> M
    D[Environment variables] --> M
    E[Command line] --> M
    M -->|section = options class name| O[Options instance]
    O --> R[Module registration]
    CODE[configure delegate in code] --> O
```

Where a registration method accepts a delegate (for example `AddCustomSerilog(configurator: ...)`), the delegate runs **after** binding, so code wins over configuration.

## Environment variables

Replace `:` with a double underscore `__`:

| Configuration key | Environment variable |
| --- | --- |
| `HealthCheckOptions:RequestTimeoutSecond` | `HealthCheckOptions__RequestTimeoutSecond` |
| `OpenTelemetryOptions:JaegerOptions:Enabled` | `OpenTelemetryOptions__JaegerOptions__Enabled` |
| `EventStoreDbOptions:SubscriptionOptions:SubscriptionId` | `EventStoreDbOptions__SubscriptionOptions__SubscriptionId` |

Array items use the index: `Section__Items__0=value`. Environment variables override JSON files in the default host configuration order.

## Key index

| Section | Module | Page |
| --- | --- | --- |
| `InstrumentationName` (root key) | Diagnostics and telemetry source or meter name | [Core diagnostics](/guide/modules/core/diagnostics) |
| `MessagingOptions` | Core messaging and outbox | [Core messaging](/guide/modules/core/messaging) |
| `CacheOptions` | Caching | [Caching configuration](/guide/modules/caching/configuration) |
| `CorsOptions`, `RateLimitOptions` | Web | [Web](/guide/modules/web) |
| `JwtOptions`, `OAuthOptions`, `PolicyOptions` | Security | [Security](/guide/modules/security) |
| `OpenApiOptions` | OpenAPI | [OpenAPI](/guide/modules/openapi) |
| `HealthCheckOptions`, `HEALTHCHECKSUI_URLS` | Health checks | [Health checks](/guide/modules/health-check) |
| `OpenTelemetryOptions`, `OTEL_EXPORTER_OTLP_ENDPOINT` | OpenTelemetry | [OpenTelemetry](/guide/modules/opentelemetry) |
| `SerilogOptions` | Serilog logging | [Serilog logging](/guide/modules/serilog-logging) |
| `EmailOptions` | Email | [Email](/guide/modules/email) |
| `PostgresOptions` | EF Core PostgreSQL | [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres) |
| `MongoOptions` | MongoDB | [MongoDB](/guide/modules/persistence-mongo) |
| `MartenOptions` | Marten | [Marten](/guide/modules/persistence-marten) |
| `EventStoreDbOptions` | EventStoreDB | [EventStoreDB](/guide/modules/persistence-eventstoredb) |
| `WolverineBusOptions` | Wolverine | [Wolverine](/guide/modules/wolverine) |
| `WolverineInMemoryBusOptions` | Wolverine InMemory | [Wolverine InMemory](/guide/modules/wolverine-inmemory) |
| `ConnectionStrings:<name>` | Any module that supports a named connection | See the module page and [Aspire integrations](/guide/modules/aspire-integrations) |

Each module page has an **Options** table with defaults, environment variable forms, and a scenario list.

## Connection strings and Aspire

Aspire injects connection strings as `ConnectionStrings__<resource-name>`. Modules that accept a connection string name read that key and, when it has a value, use the Aspire client integration. When the key is empty they fall back to their own options. The specifics differ per module, so read the **Registration** section of the page.

## Layering across environments

| Environment | Typical source | Example |
| --- | --- | --- |
| Local development | `appsettings.Development.json`, user secrets, Aspire | Insecure containers, console exporters |
| Test | `ASPNETCORE_ENVIRONMENT=Test` | Exporters, health UI and resource checks are skipped by Squirrel modules that check `IsTest()` |
| Staging and production | Environment variables, secret store | Real endpoints, secrets from a vault |

```json
{
  "OpenTelemetryOptions": { "UseConsoleExporter": true },
  "SerilogOptions": { "UseConsole": true }
}
```

## Secrets

> [!CAUTION]
> Never commit passwords, API keys, connection strings or signing keys. Use user secrets locally (`dotnet user-secrets set "EmailOptions:MimeKitOptions:Password" "..."`), and environment variables or a secret manager in deployed environments.

## Validation and defaults

- Defaults live in the options classes, so omitted keys are safe.
- Several nested options are `null` until their section exists. This matters for `OpenTelemetryOptions` (see its page), `EventStoreDbOptions:SubscriptionOptions` and similar. If a feature seems silently disabled, check that the nested section is present.
- Modules that use `AddValidationOptions` validate required values at first use and throw a descriptive error.

## Inspecting effective configuration

Use .NET's debug view to see which source supplied each value:

```csharp
if (app.Environment.IsDevelopment())
{
    app.MapGet("/debug/config", () => ((IConfigurationRoot)app.Configuration).GetDebugView());
}
```

Do not expose this endpoint in production, it prints secrets.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Setting is ignored | Wrong section name (it must be the options class name), or a code delegate overrides it. |
| Environment variable ignored | Used `:` on a platform that needs `__`, or the variable name is misspelled. |
| Nested feature disabled | The nested section was never created, so the property is `null`. |
| Different value in Docker | A later source (environment variable) overrides the JSON file. |

## Next steps

- [Quickstart](/guide/quickstart)
- [Package catalog](/guide/packages)
- [Troubleshooting](/guide/reference/troubleshooting)
