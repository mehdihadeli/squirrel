# Squirrel.Persistence.Marten

`Squirrel.Persistence.Marten` registers a Marten event store on PostgreSQL, with event sourcing, an asynchronous subscription that forwards events to the internal event bus, and an async daemon.

Use this package when you want:

- Event sourcing on PostgreSQL through Marten, with lightweight sessions.
- Separate write-model and read-model schemas.
- Events forwarded to Squirrel's internal event bus through a Marten async projection.

## What gets registered

`AddMartenDb` registers these services:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `MartenEventStore` | Event sourcing | Event store used by `AddEventSourcing`. |
| Marten `IDocumentStore` | Singleton | Created from `MartenOptions`, using Newtonsoft serialization. |
| Marten sessions | Lightweight | Sessions are created with `UseLightweightSessions`. |
| `MartenSubscription` | Async projection | Forwards events to `IInternalEventBus` through `MartenEventsConsumer`. |
| Async daemon | `DaemonMode.Solo` | Runs the async projections in the current process. |

Database changes are applied on startup with `CreateOrUpdate`, and schema objects are created when needed.

## Install

```bash
dotnet add package Squirrel.Persistence.Marten
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMartenDb(
    builder.Configuration,
    configureOptions: storeOptions =>
    {
        // Marten StoreOptions customization runs after Squirrel defaults.
    },
    scanAssemblies: typeof(Program).Assembly
);
```

Parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `configuration` | none | Configuration used to bind `MartenOptions`. |
| `configureOptions` | `null` | Callback to change Marten's `StoreOptions`. It runs last, so it can override Squirrel's defaults. |
| `configurator` | `null` | Callback to change `MartenOptions` after binding. |
| `scanAssemblies` | calling assembly | Assemblies scanned for event sourcing registrations. |

## Schemas

The write model and read model each use a PostgreSQL schema. The `SchemaName` environment variable, when set, overrides both values:

| Source | Write schema (events) | Read schema (documents) |
| --- | --- | --- |
| Default | `MartenOptions:WriteModelSchema` (`public`) | `MartenOptions:ReadModelSchema` (`public`) |
| `SchemaName` environment variable set | `SchemaName` | `SchemaName` |

## Configuration

Options bind from the `MartenOptions` section. Each setting can also be set with an environment variable, using `__` between levels.

| Setting | Environment variable | Default | Used by registration |
| --- | --- | --- | --- |
| `MartenOptions:ConnectionString` | `MartenOptions__ConnectionString` | none | Yes. Passed to `storeOptions.Connection`. |
| `MartenOptions:WriteModelSchema` | `MartenOptions__WriteModelSchema` | `public` | Yes, unless `SchemaName` is set. |
| `MartenOptions:ReadModelSchema` | `MartenOptions__ReadModelSchema` | `public` | Yes, unless `SchemaName` is set. |
| `MartenOptions:UseMetadata` | `MartenOptions__UseMetadata` | `true` | Yes. Enables causation, correlation, and header metadata. |
| `MartenOptions:ShouldRecreateDatabase` | `MartenOptions__ShouldRecreateDatabase` | `false` | No. The option is declared but not read by `AddMartenDb`. |
| `MartenOptions:DaemonMode` | `MartenOptions__DaemonMode` | `Disabled` | No. The daemon is always started with `DaemonMode.Solo`. |

Example `appsettings.json`:

```json
{
  "MartenOptions": {
    "ConnectionString": "Host=localhost;Port=5432;Database=events;Username=app;Password=secret",
    "WriteModelSchema": "events",
    "ReadModelSchema": "read",
    "UseMetadata": true
  }
}
```

::: warning Secrets
Store the connection string with a password in an environment variable or a secret store.
:::

## Next steps

- [Core](/guide/modules/core): the event sourcing abstractions this package implements.
- [Abstractions](/guide/modules/abstractions): `IInternalEventBus` and related contracts.
- [Packages](/guide/packages): the full list of Squirrel packages.
