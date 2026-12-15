# Squirrel.Persistence.Marten

Marten document and event-sourcing store on PostgreSQL.

## Install

```bash
dotnet add package Squirrel.Persistence.Marten
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMartenDb(
    builder.Configuration,
    null,
    null,
    typeof(OrderAggregate).Assembly);
```

| Parameter | Default | Purpose |
| --- | --- | --- |
| `configuration` | none | Source of the `MartenOptions` section. |
| `configureOptions` | `null` | Configures Marten `StoreOptions`. |
| `configurator` | `null` | Overrides `MartenOptions` after binding. |
| `scanAssemblies` | calling assembly | Assemblies scanned for Marten projections and event consumers. |

The registration uses event sourcing and lightweight sessions. The schema is set from `WriteModelSchema` and `ReadModelSchema`. The environment variable `SchemaName`, when set, overrides both schemas.

## Configuration

`MartenOptions` is bound from the `MartenOptions` section. Environment variables use `__`, for example `MartenOptions__ConnectionString`.

| Property | Default | Purpose |
| --- | --- | --- |
| `ConnectionString` | none | PostgreSQL connection string. |
| `WriteModelSchema` | `public` | Schema for event storage. |
| `ReadModelSchema` | `public` | Schema for read models. |
| `UseMetadata` | `true` | Enables Marten metadata on events. |
| `ShouldRecreateDatabase` | `false` | Defined but not read by the package. |
| `DaemonMode` | `Disabled` | Defined but not read. The daemon runs in `Solo` mode. |

```json
{
  "MartenOptions": {
    "ConnectionString": "Host=localhost;Database=orders;Username=postgres;Password=postgres",
    "WriteModelSchema": "events",
    "ReadModelSchema": "read"
  }
}
```
