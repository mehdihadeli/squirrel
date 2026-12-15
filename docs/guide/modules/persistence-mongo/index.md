# Squirrel.Persistence.Mongo

`Squirrel.Persistence.Mongo` registers a MongoDB context, generic repositories, and a unit of work, with BSON conventions, a health check, and OpenTelemetry tracing.

Use this package when you want:

- A MongoDB database registered as a scoped context (`IMongoDbContext`).
- Transient repositories (`IMongoRepository<,>`) and a unit of work (`IMongoUnitOfWork<>`).
- Consistent BSON conventions (camelCase elements, string enums, `DateTime` and `Guid` serializers) applied once per process.

## What gets registered

`AddMongoDbContext<TContext>` registers these services:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `IMongoClient` | Singleton | MongoDB client. |
| `IMongoDatabase` | Singleton | Database taken from the connection string. |
| `TContext` and `IMongoDbContext` | Scoped | Your `MongoDbContext` subclass. |
| `IMongoRepository<,>` (`MongoRepository<,>`) | Transient | Generic repository. |
| `IMongoUnitOfWork<>` (`MongoUnitOfWork<>`) | Transient | Unit of work. |
| Health check `MongoDB.Driver` | Health check | Added unless `DisableHealthChecks` is `true`. |

`TContext` must derive from `MongoDbContext` and implement `IMongoDbContext`.

## Install

```bash
dotnet add package Squirrel.Persistence.Mongo
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddMongoDbContext<AppMongoContext>(connectionStringName: "mongo");
```

Parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `connectionStringName` | `null` | Name of a connection string to use, for example one injected by Aspire. |
| `configureClientSettings` | `null` | Callback to change `MongoClientSettings`. See the note below. |

### How the connection is chosen

| Case | Behavior |
| --- | --- |
| `connectionStringName` is set and a connection string with that name exists | Calls Aspire's `AddMongoDBClient(name)`. Aspire owns the client settings. |
| Otherwise | Uses `MongoOptions:ConnectionString` and creates the client directly. Throws if it is null. |

::: warning configureClientSettings is not applied in the direct path
When no Aspire connection name is used, the registration builds `MongoClientSettings` (applying tracing and `configureClientSettings`), but then creates the client with `new MongoClient(connectionString)`. The settings object is discarded, so `configureClientSettings` and the tracing subscriber have no effect on the client in this path. Do not rely on `configureClientSettings` until this is fixed. Use the Aspire path, or set the options directly on the connection string (for example `?retryWrites=true`).
:::

## Configuration

Options bind from the `MongoOptions` section. Each setting can also be set with an environment variable, using `__` between levels.

| Setting | Environment variable | Default | Purpose |
| --- | --- | --- | --- |
| `MongoOptions:ConnectionString` | `MongoOptions__ConnectionString` | none (required) | MongoDB connection string. Must include a database name. |
| `MongoOptions:DisableTracing` | `MongoOptions__DisableTracing` | `false` | Skips the diagnostics activity subscriber and the OpenTelemetry tracing source. |
| `MongoOptions:DisableHealthChecks` | `MongoOptions__DisableHealthChecks` | `false` | Skips the `MongoDB.Driver` health check. |

Example `appsettings.json`:

```json
{
  "MongoOptions": {
    "ConnectionString": "mongodb://localhost:27017/appdb",
    "DisableTracing": false,
    "DisableHealthChecks": false
  }
}
```

## Next steps

- [Aspire integrations](/guide/modules/aspire-integrations): how Aspire supplies the named connection string.
- [OpenTelemetry](/guide/modules/opentelemetry): where the tracing source is exported.
- [Health check](/guide/modules/health-check): how the `MongoDB.Driver` check is reported.
- [Packages](/guide/packages): the full list of Squirrel packages.
