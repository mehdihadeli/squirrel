---
title: Persistence with MongoDB
description: Register a MongoDB context, repositories and unit of work with Squirrel. Connection handling, BSON conventions, the deferred command model, paging, transactions, options and known gaps.
---

# Persistence with MongoDB

`Squirrel.Persistence.Mongo` gives a service a MongoDB context (`MongoDbContext`) with a buffered command model, a generic repository, a unit of work, a pipeline behavior for transactions, process-wide BSON conventions, Sieve based paging, a health check and tracing.

## At a glance

- **Package:** `Squirrel.Persistence.Mongo`
- **Namespaces:** `Squirrel.Persistence.Mongo`, `Squirrel.Persistence.Mongo.Extensions`, `Squirrel.Abstractions.Persistence.Mongo`
- **Install:** `dotnet add package Squirrel.Persistence.Mongo`
- **Registration:** `builder.AddMongoDbContext<TContext>(connectionStringName, configureClientSettings)`
- **Options:** `MongoOptions` (section `MongoOptions`)
- **Key types:** `MongoDbContext`, `MongoRepository<TDbContext, TEntity, TKey>`, `MongoRepository<TDbContext, TEntity>`, `MongoUnitOfWork<TContext>`, `MongoTxBehavior<TRequest, TResponse>`, `ImmutablePocoConvention`
- **Related:** [Core persistence](/guide/modules/core/persistence) (shared contracts), [Aspire integrations](/guide/modules/aspire-integrations)

## How it fits

```mermaid
flowchart LR
    H[Handler] --> R[Repository]
    R -->|AddCommand| Ctx[MongoDbContext<br/>command buffer]
    H --> U[IMongoUnitOfWork]
    U -->|SaveChangesAsync| Ctx
    Ctx -->|execute buffered commands| DB[(MongoDB)]
    R -->|reads run immediately| DB
```

Reads (`Find*`, `Any*`, `GetAll*`, paging) go straight to MongoDB. Writes (`AddAsync`, `UpdateAsync`, `Delete*`) are not executed when called. They are queued on the context and run when `SaveChangesAsync` is called. This is the main difference from EF Core, where tracked changes are also deferred but the context tracks entities.

## Registration

```csharp
public static IHostApplicationBuilder AddMongoDbContext<TContext>(
    this IHostApplicationBuilder builder,
    string? connectionStringName = null,
    Action<MongoClientSettings>? configureClientSettings = null)
    where TContext : MongoDbContext, IMongoDbContext
```

```csharp
builder.AddMongoDbContext<CatalogMongoContext>();
```

```csharp
public class CatalogMongoContext(IMongoClient client, IMongoDatabase database)
    : MongoDbContext(client, database);
```

### What is registered

| Service | Lifetime | Notes |
| --- | --- | --- |
| `IMongoClient` | Singleton | Created from the connection string, or by Aspire when a connection name is used. |
| `IMongoDatabase` | Singleton | Direct path only (see the warning below). Database name comes from the connection string. |
| `TContext` and `IMongoDbContext` | Scoped | One context per scope. |
| `IMongoRepository<,>` mapped to `MongoRepository<,>` | Transient | See the warning below. |
| `IMongoUnitOfWork<>` mapped to `MongoUnitOfWork<>` | Transient | Works as a generic registration. |
| Health check `MongoDB.Driver`, tag `live` | | Direct path, unless `DisableHealthChecks` is `true`. |
| Tracing source `MongoDB.Driver.Core.Extensions.DiagnosticSources` | | Direct path, unless `DisableTracing` is `true`. |

### Connection selection

| Case | Behavior |
| --- | --- |
| No name, or the name has no value in `ConnectionStrings` | Direct path. Uses `MongoOptions:ConnectionString` (throws if null) and requires a database name in the URL. |
| A name with a value in `ConnectionStrings` | Calls Aspire's `AddMongoDBClient(name)`. Aspire owns the client, health check and tracing. |

> [!WARNING]
> In the direct path the code builds `MongoClientSettings` (tracing subscriber, your `configureClientSettings`, logging), then creates the client with `new MongoClient(connectionString)`. The settings object is discarded, so `configureClientSettings` and the tracing subscriber have no effect. Put driver options in the connection string until this is fixed.

> [!WARNING]
> `IMongoDatabase` is registered only in the direct path. With a connection name, `AddMongoDBClient` registers the client, and `CatalogMongoContext` needs an `IMongoDatabase`, so resolving the context can fail. Register the database yourself in that case: `builder.Services.AddSingleton(sp => sp.GetRequiredService<IMongoClient>().GetDatabase("catalog"))`.

> [!WARNING]
> `IMongoRepository<,>` is mapped to `MongoRepository<,>`. `MongoRepository<TDbContext, TEntity>` takes a context type as its first argument and does not implement `IMongoRepository`. The mapping therefore does not produce a usable repository. Define concrete repositories (below) and register them yourself.

## Options

| Setting | Environment variable | Default | Effect |
| --- | --- | --- | --- |
| `MongoOptions:ConnectionString` | `MongoOptions__ConnectionString` | none | Required in the direct path. Must include the database name. |
| `MongoOptions:DisableTracing` | `MongoOptions__DisableTracing` | `false` | Skips the tracing source registration (direct path). |
| `MongoOptions:DisableHealthChecks` | `MongoOptions__DisableHealthChecks` | `false` | Skips the `MongoDB.Driver` health check (direct path). |

```json
{
  "MongoOptions": {
    "ConnectionString": "mongodb://localhost:27017/catalog?retryWrites=true",
    "DisableTracing": false,
    "DisableHealthChecks": false
  }
}
```

```bash
MongoOptions__ConnectionString=mongodb://localhost:27017/catalog?retryWrites=true
MongoOptions__DisableTracing=false
MongoOptions__DisableHealthChecks=false
```

With Aspire, the connection arrives as `ConnectionStrings__<name>`, and the Aspire switches live under `Aspire:Mongo:Driver`, for example `Aspire:Mongo:Driver:DisableHealthChecks`.

## BSON conventions

On first call, `AddMongoDbContext` registers these for the whole process (once, guarded by a lock):

| Convention or serializer | Effect |
| --- | --- |
| `CamelCaseElementNameConvention` | Field names are camelCase. |
| `IgnoreExtraElementsConvention(true)` | Unknown fields in a document are ignored on read. |
| `EnumRepresentationConvention(BsonType.String)` | Enums are stored as strings. |
| `IgnoreIfDefaultConvention(false)` | Default values are written. |
| `ImmutablePocoConvention` | Read-only properties are mapped through a constructor whose parameters match the property names and types. |
| `DateTimeSerializer.LocalInstance` | `DateTime` values are stored and read as local time. |
| `GuidSerializer(CSharpLegacy)` | Guids use the legacy C# representation. |

`LocalTimeSerializer.cs` also defines `LocalDateTimeSerializationProvider`, which is not registered by default.

> [!IMPORTANT]
> These registrations are global to the process. They affect every Mongo driver user in the same process and cannot be changed after the first call. The legacy Guid format is not readable by other languages without conversion, so decide on it before you store production data.

An immutable entity is mapped through its constructor:

```csharp
public class Product : IEntity<Guid>
{
    public Product(Guid id, string name, decimal price, DateTime created, int? createdBy)
    {
        Id = id; Name = name; Price = price; Created = created; CreatedBy = createdBy;
    }

    public Guid Id { get; }
    public string Name { get; }
    public decimal Price { get; }
    public DateTime Created { get; }
    public int? CreatedBy { get; }

    object IHaveIdentity.Id => Id;
}
```

## The context

`MongoDbContext` holds the database, the client and a list of buffered commands.

| Member | Behavior |
| --- | --- |
| `GetCollection<T>(name?)` | Returns the collection named by the argument, or the pluralized snake_case type name, for example `Product` becomes `products` and `OrderLine` becomes `order_lines`. |
| `AddCommand(Func<Task>)` | Queues a command. Repositories use this for all writes. |
| `SaveChangesAsync` | Starts a session and a transaction, runs all queued commands with `Task.WhenAll`, commits, clears the queue, and returns the number of commands. On a non-transactional server it falls back to running the commands without a transaction. On error it aborts and clears the queue, then rethrows. |
| `BeginTransactionAsync`, `CommitTransactionAsync`, `RollbackTransaction` | Manual session control. |
| `ExecuteTransactionalAsync(action)` | Begins, runs your action, commits, rolls back on error. |

> [!CAUTION]
> The buffered commands call the collection directly and are not passed the session. So the session and its transaction do not include them, and the commands run concurrently through `Task.WhenAll` (order is not guaranteed). Treat `SaveChangesAsync` as a batch executor, not as an atomic multi-document write. If you need atomicity, write your own commands that take `context.Session`. On a standalone server the transaction path can also run commands a second time in the fallback branch, so test against your topology.

## Repositories

Derive a concrete repository and register it:

```csharp
public interface IProductRepository : IMongoRepository<Product, Guid>;

public class ProductRepository(CatalogMongoContext context, ISieveProcessor sieve)
    : MongoRepository<CatalogMongoContext, Product>(context, sieve), IProductRepository;
```

```csharp
builder.Services.AddTransient<IProductRepository, ProductRepository>();
```

`MongoRepository<TDbContext, TEntity>` uses `Guid` ids. Use `MongoRepository<TDbContext, TEntity, TKey>` for other id types. It needs an `ISieveProcessor` from the container.

| Operation | Behavior |
| --- | --- |
| `FindByIdAsync` | `Eq(Id, id)` filter, first or default. |
| `FindOneAsync(predicate)` | `SingleOrDefault`, so it throws when more than one document matches. |
| `FindAsync(predicate)`, `GetAllAsync()`, `AnyAsync(predicate)`, `CountAsync()` | Run immediately. |
| `AddAsync`, `UpdateAsync` (replace by id), `DeleteAsync(entity)`, `DeleteByIdAsync`, `DeleteRangeAsync` | Queued until `SaveChangesAsync`. |
| `DeleteAsync(predicate)` | Queued, but deletes only the first match (`DeleteOne`). |
| `ProjectBy` | Returns an `IQueryable` for projections. |
| `GetByPageFilter` | Paging and filtering with Sieve (below). |
| Any method taking a specification (`ISpecification`) | Throws `NotImplementedException`. |

### Paging

`GetByPageFilter` applies the `IPageRequest` (`PageNumber`, `PageSize`, `SortOrder`, `Filters`) with Sieve, orders by the sort expression you pass (descending), runs a count and then the page query, and returns an `IPageList<T>`. The page query executes synchronously on the LINQ provider.

## Unit of work

`MongoUnitOfWork<TContext>` exposes `SaveChangesAsync` and the transaction methods, all delegating to the context.

```csharp
public class CreateProductHandler(IProductRepository products, IMongoUnitOfWork<CatalogMongoContext> uow)
    : ICommandHandler<CreateProduct, Guid>
{
    public async ValueTask<Guid> Handle(CreateProduct command, CancellationToken ct)
    {
        var product = new Product(Guid.NewGuid(), command.Name, command.Price, DateTime.Now, null);
        await products.AddAsync(product, ct);     // queued
        await uow.SaveChangesAsync(ct);           // executed
        return product.Id;
    }
}
```

## Transaction behavior

`MongoTxBehavior<TRequest, TResponse>` is a pipeline behavior for requests that implement `ITxRequest`. It begins a session and transaction, calls the next step, then commits, or rolls back on an exception. Other requests pass through. It logs the request as JSON at debug level.

```csharp
builder.Services.AddMediator(o => o.PipelineBehaviors = [typeof(MongoTxBehavior<,>)]);
```

> [!NOTE]
> Transactions need a replica set or a sharded cluster. A standalone server does not support them. The behavior only begins and commits a session. The handler must still call `SaveChangesAsync` to run the queued writes, and as noted above those writes do not use the session.

## Usage scenarios

### 1. Local development with one Mongo container

```bash
docker run -d -p 27017:27017 mongo
MongoOptions__ConnectionString=mongodb://localhost:27017/catalog
```

```csharp
builder.AddMongoDbContext<CatalogMongoContext>();
builder.Services.AddTransient<IProductRepository, ProductRepository>();
builder.Services.AddTransient(typeof(IMongoUnitOfWork<>), typeof(MongoUnitOfWork<>));
```

Why this configuration: the direct path needs only a connection string with a database name. Health check and tracing are registered for you.

### 2. Aspire-hosted Mongo

```csharp
// AppHost
var mongo = builder
    .AddAspireMongoDB("mongo")
    .AddAspireMongoDatabase("catalogdb", databaseName: "catalog");

builder.AddProject<Projects.Catalog>("catalog").WithReference(mongo);
```

```csharp
// Service
builder.AddMongoDbContext<CatalogMongoContext>(connectionStringName: "catalogdb");
builder.Services.AddSingleton(sp => sp.GetRequiredService<IMongoClient>().GetDatabase("catalog"));
```

Why this configuration: Aspire injects the connection and owns health checks and tracing. You register `IMongoDatabase` yourself, because the Aspire path does not. `AddAspireMongoDatabase` is an extension on the tuple returned by the server helper. With `useExistingServerInstance: true` in publish mode, the name becomes a plain connection string instead. See [Aspire integrations](/guide/modules/aspire-integrations).

### 3. Replica set with transactions

```bash
MongoOptions__ConnectionString=mongodb://mongo1:27017,mongo2:27017/catalog?replicaSet=rs0&retryWrites=true&w=majority
```

```csharp
builder.Services.AddMediator(o => o.PipelineBehaviors = [typeof(MongoTxBehavior<,>)]);
```

Why this configuration: transactions need a replica set. Verify atomic behavior with your own test, because of the caution above.

### 4. Read-only query service

```csharp
public class ProductQueries(CatalogMongoContext context)
{
    public Task<List<ProductSummary>> TopAsync(CancellationToken ct) =>
        context.GetCollection<Product>()
            .AsQueryable()
            .OrderByDescending(p => p.Created)
            .Take(10)
            .Select(p => new ProductSummary(p.Id, p.Name))
            .ToListAsync(ct);
}
```

Why this configuration: queries need no repository or unit of work, and they go straight to the collection.

### 5. Disable tracing and health check

```bash
MongoOptions__DisableTracing=true
MongoOptions__DisableHealthChecks=true
```

Why this configuration: use it when another component already reports Mongo health, or in tests where you do not want exporters.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `InvalidOperationException` about the database name | The connection string has no database, for example `mongodb://host:27017` instead of `mongodb://host:27017/db`. |
| Cannot resolve `IMongoDatabase` | Aspire path, where the database is not registered. Register it yourself. |
| Writes do nothing | Nothing called `SaveChangesAsync`. |
| `NotImplementedException` on a repository method | Specification overloads are not implemented for Mongo. |
| Dates shift by the time zone | Local `DateTime` serialization. Prefer `DateTimeOffset` or store UTC explicitly. |
| BSON registration errors in tests | Another test already registered a conflicting serializer in the same process. |
| `configureClientSettings` has no effect | Direct path discards the settings. Use the connection string. |

## Next steps

- [Core persistence](/guide/modules/core/persistence) for shared contracts and `IRepository` members.
- [Aspire integrations](/guide/modules/aspire-integrations) for the AppHost helper.
- [Health checks](/guide/modules/health-check) for exposing the Mongo health check.
- [Packages](/guide/packages)
