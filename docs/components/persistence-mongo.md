# Squirrel.Persistence.Mongo

MongoDB context, repositories, unit of work, tracing, and health checks.

## Install

```bash
dotnet add package Squirrel.Persistence.Mongo
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddMongoDbContext<AppMongoContext>("catalogdb");
```

| Parameter | Default | Purpose |
| --- | --- | --- |
| `TContext` | none | Context type. Must derive from `MongoDbContext` and implement `IMongoDbContext`. |
| `connectionStringName` | `null` | Aspire connection string name. When blank, `MongoOptions:ConnectionString` is used. |
| `configureClientSettings` | `null` | Intended to configure `MongoClientSettings`. Currently has no effect (see known issues). |

The database name is taken from the connection string URL. Repositories and the unit of work are registered for the context.

## Configuration

`MongoOptions` is bound from the `MongoOptions` section. Environment variables use `__`, for example `MongoOptions__ConnectionString`.

| Property | Default | Purpose |
| --- | --- | --- |
| `ConnectionString` | none | MongoDB connection string, used when the named connection string is not set. |
| `DisableTracing` | `false` | Skips tracing instrumentation. |
| `DisableHealthChecks` | `false` | Skips the MongoDB health check. |

```json
{
  "MongoOptions": {
    "ConnectionString": "mongodb://localhost:27017/catalog"
  }
}
```

## Known issues

- `configureClientSettings` is accepted but never invoked, so client settings cannot be customized through it yet.
