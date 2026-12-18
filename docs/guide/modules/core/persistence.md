---
title: Persistence
description: EF Core unit of work, transaction pipeline behavior, repositories, DbContext base class, interceptors and ID converters in Squirrel.Core (package Squirrel.CoreKit).
---

# Persistence

The `Squirrel.Core.Persistence.EfCore` namespace is the provider-neutral Entity Framework Core layer of Squirrel. It supplies a `DbContext` base class, a unit of work, a generic repository, a Mediator transaction behavior, `SaveChanges` interceptors and value converters for strongly typed IDs. Provider packages such as [EF Core Postgres](/guide/modules/persistence-efcore-postgres) plug a database into it.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions`, `Microsoft.EntityFrameworkCore`, `Ardalis.Specification.EntityFrameworkCore` and `Sieve`)
- Namespaces: `Squirrel.Core.Persistence.EfCore`, `Squirrel.Core.Persistence.EfCore.Interceptors`, `Squirrel.Core.Persistence.EfCore.Converters`; contracts in `Squirrel.Abstractions.Persistence` and `Squirrel.Abstractions.Persistence.EfCore`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: none in Core itself. The provider package (for example `AddPostgresDbContext<TDbContext>`) registers the `DbContext`, the interceptors and the scanned repositories and units of work. `AddCoreServices()` does not register anything from this namespace.
- Options: this namespace has no options class and no configuration keys, so no environment variables apply. Provider options (connection string and so on) belong to the provider package.
- Key types: `EfDbContextBase`, `EfUnitOfWork<TDbContext>`, `EfTxBehavior<TRequest, TResponse>`, `EfRepositoryBase<TDbContext, TEntity, TKey>`, `EfRepository<TDbContext, TEntity>`, `StronglyTypedIdValueConverterSelector<TId>`, `ConcurrencyInterceptor`, `AuditInterceptor`, `SoftDeleteInterceptor`, `AggregatesDomainEventsStorageInterceptor`, `GuidIdGeneratorInterceptor`

> [!NOTE]
> The [Core](/guide/modules/core) page calls the package `Squirrel.Core`. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id used here.

## Why this layer exists

Application handlers should express intent ("place this order") without knowing how a transaction is opened, when domain events are published, or how soft deletes are enforced. This layer moves those concerns into infrastructure:

- A **unit of work** groups changes and decides when they are saved or committed.
- A **repository** gives handlers a collection-like API over `DbSet<TEntity>` and Ardalis specifications.
- **Interceptors** stamp audit columns, convert deletes into updates and move aggregate events into per-request storage, all inside `SaveChanges`.
- A **pipeline behavior** wraps a command in a transaction and publishes domain events before the commit.

For the background on the patterns, see [Persistence patterns](/guide/concepts/persistence-patterns).

```mermaid
flowchart TD
    H["Command handler"] --> UOW["EfUnitOfWork (TDbContext)"]
    H --> REPO["EfRepositoryBase (TDbContext, TEntity, TKey)"]
    TX["EfTxBehavior (ITxRequest only)"] --> DB["EfDbContextBase"]
    UOW --> DB
    REPO --> DB
    DB --> INT["SaveChanges interceptors"]
    INT --> PROV["Provider (Npgsql, InMemory)"]
```

## Contracts in Squirrel.Abstractions

| Type | Members | Implemented by |
| --- | --- | --- |
| `IUnitOfWork` | `BeginTransactionAsync`, `SaveChangesAsync`, `IDisposable` | `EfUnitOfWork<TDbContext>` |
| `ITransactionAble` | `BeginTransactionAsync`, `RollbackTransactionAsync`, `CommitTransactionAsync` | `EfUnitOfWork<TDbContext>` |
| `ITxDbContextExecution` | `ExecuteTransactionalAsync(Func<Task>)`, `ExecuteTransactionalAsync<T>(Func<Task<T>>)` | `EfUnitOfWork<TDbContext>`, `EfDbContextBase` |
| `IRetryDbContextExecution` | `RetryOnExceptionAsync(Func<Task>)`, `RetryOnExceptionAsync<TResult>(Func<Task<TResult>>)` | `EfUnitOfWork<TDbContext>`, `EfDbContextBase` |
| `IEfUnitOfWork` | Combines the four interfaces above | `EfUnitOfWork<TDbContext>` |
| `IEfUnitOfWork<TContext>` | Adds `TContext DbContext { get; }` | `EfUnitOfWork<TDbContext>` |
| `IDbContext` | `Set<TEntity>()`, `BeginTransactionAsync(IsolationLevel, ...)`, `CommitTransactionAsync`, `RollbackTransactionAsync`, `SaveEntitiesAsync`, `SaveChangesAsync` | `EfDbContextBase` |
| `IDbFacadeResolver` | `DatabaseFacade Database { get; }` | `EfDbContextBase` |
| `IRepository<TEntity, TId>` | `IReadRepository` plus `IWriteRepository` | `EfRepositoryBase<TDbContext, TEntity, TKey>` |
| `ITxRequest` | Marker interface | `ITxCommand` and `ITxCommand<T>` |

`ITxCommand` and `ITxCommand<T>` live in `Squirrel.Abstractions.Commands` and extend `ITxRequest`. See [Commands and queries](/guide/modules/core/commands-and-queries).

## The DbContext base class

`Squirrel.Core.Persistence.EfCore.EfDbContextBase` is an abstract class that derives from `DbContext` and implements `IDbContext`, `IDbFacadeResolver` and `IDomainEventContext`. Derive your context from it and pass the options through:

```csharp
using Microsoft.EntityFrameworkCore;
using Squirrel.Core.Persistence.EfCore;

namespace Shop.Orders.Data;

public class OrdersDbContext(DbContextOptions<OrdersDbContext> options) : EfDbContextBase(options)
{
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<Customer> Customers => Set<Customer>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(OrdersDbContext).Assembly);

        // Run last so entity types configured above are visible to the soft delete and version rules.
        base.OnModelCreating(modelBuilder);
    }
}
```

### Model conventions applied in OnModelCreating

| Entity implements | What `EfDbContextBase` does |
| --- | --- |
| `IHaveSoftDelete` | Adds a shadow `bool` property named `IsDeleted` and a global query filter equal to `EF.Property<bool>(entity, "IsDeleted") == false`. |
| `IHaveAggregateVersion` | Marks the `OriginalVersion` property with `IsRowVersion()`. |

The base class only configures the model. Converting deletes to updates is the job of `SoftDeleteInterceptor`, and bumping the version is the job of `ConcurrencyInterceptor`. Neither interceptor is attached by `EfDbContextBase`.

> [!IMPORTANT]
> The aggregate and entity base classes in `Squirrel.Core.Domain` (`Aggregate`, `Entity`) do not implement `IHaveSoftDelete`, `IHaveAudit` or `IHaveAggregateVersion`. Implement the interfaces you need on your own types.

### Members of EfDbContextBase

| Member | Behavior |
| --- | --- |
| `BeginTransactionAsync(IsolationLevel, CancellationToken)` | Starts `Database.BeginTransactionAsync` if no transaction is held by the context. The `IsolationLevel` argument is accepted but not passed to the database. |
| `CommitTransactionAsync(CancellationToken)` | Calls `SaveChangesAsync`, then commits the held transaction. On any exception it rolls back and rethrows. It always disposes and clears the held transaction. |
| `RollbackTransactionAsync(CancellationToken)` | Rolls back the held transaction and disposes it. |
| `SaveEntitiesAsync(CancellationToken)` | Returns `true` without saving. It is a placeholder. |
| `RetryOnExceptionAsync(...)` | Runs the delegate through `Database.CreateExecutionStrategy().ExecuteAsync`. |
| `ExecuteTransactionalAsync(...)` | Creates an execution strategy, opens a transaction inside it, runs the delegate, commits, and rolls back on exception. It does not call `SaveChangesAsync`. |
| `DequeueUncommittedDomainEvents()` | Scans the change tracker for `IAggregateBase` entries, dequeues their uncommitted events and returns them as an immutable list. |

> [!WARNING]
> `CommitTransactionAsync` on the context awaits the held transaction without a null check. Calling it when no transaction was begun throws `NullReferenceException`, which then triggers the rollback path. Always call `BeginTransactionAsync` first, or use `ExecuteTransactionalAsync`.

## Unit of work

`Squirrel.Core.Persistence.EfCore.EfUnitOfWork<TDbContext>` implements `IEfUnitOfWork<TDbContext>` for any `TDbContext` derived from `EfDbContextBase`. Its constructor takes the context, `IDomainEventsAccessor`, `IDomainEventPublisher` and an `ILogger`.

| Member | Behavior |
| --- | --- |
| `DbContext` | The wrapped context. |
| `Set<TEntity>()` | Delegates to `context.Set<TEntity>()`. |
| `BeginTransactionAsync(CancellationToken)` | Begins a transaction with `IsolationLevel.ReadCommitted`. |
| `BeginTransactionAsync(IsolationLevel, CancellationToken)` | Delegates to the context (isolation level ignored there, see above). |
| `SaveChangesAsync(CancellationToken)` | Dequeues domain events through `IDomainEventsAccessor`, publishes them through `IDomainEventPublisher`, then calls `context.SaveChangesAsync`. |
| `CommitTransactionAsync(CancellationToken)` | Dequeues and publishes the domain events, then calls `context.CommitTransactionAsync` (save plus commit). |
| `RollbackTransactionAsync(CancellationToken)` | Delegates to the context. |
| `RetryOnExceptionAsync(...)`, `ExecuteTransactionalAsync(...)` | Delegate to the context. |
| `Dispose()` | Only suppresses finalization. The `DbContext` lifetime stays with the container. |

Events are published before the database write. A domain event handler that fails therefore prevents the save, and handlers that add more tracked changes have those changes saved in the same call.

```mermaid
sequenceDiagram
    participant H as Handler
    participant U as EfUnitOfWork
    participant A as IDomainEventsAccessor
    participant P as IDomainEventPublisher
    participant C as EfDbContextBase
    H->>U: SaveChangesAsync()
    U->>A: DequeueUncommittedDomainEvents()
    A-->>U: events
    U->>P: PublishAsync(events)
    U->>C: SaveChangesAsync()
    C-->>H: interceptors run, rows written
```

See [Events](/guide/modules/core/events) for how `DomainEventAccessor` chooses between the per-request storage and the context.

## Transaction pipeline behavior

`EfTxBehavior<TRequest, TResponse>` is a Mediator `IPipelineBehavior<TRequest, TResponse>` constraint-bound to `IRequest<TResponse>`. Its steps:

1. If the request does not implement `ITxRequest`, call the next handler and return. Queries are never wrapped.
2. Create an execution strategy from `IDbFacadeResolver.Database`, so a retrying provider can re-run the whole block.
3. Reuse `Database.CurrentTransaction` if one exists (an inner call), otherwise begin a new transaction.
4. Run the handler.
5. Dequeue domain events through `IDomainEventsAccessor` and publish them through `IDomainEventPublisher`.
6. Commit only if this call opened the transaction. On any exception, roll back only if this call opened it, then rethrow.

The behavior also logs the request type at information level and the serialized request body at debug level. Do not put secrets in `ITxRequest` messages when debug logging is enabled.

> [!WARNING]
> `EfTxBehavior` does not call `SaveChangesAsync`. Commit without a save persists nothing. The handler must save, typically with `IEfUnitOfWork<TDbContext>.SaveChangesAsync`, or a domain event handler must do it.

### Registering the behavior

Squirrel does not register the behavior for you. Add it to the Mediator pipeline in the host that calls `AddMediator`:

```csharp
builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors = [typeof(EfTxBehavior<,>)];
});
```

The behavior needs `IDbFacadeResolver`, `IDomainEventsAccessor` and `IDomainEventPublisher` in the container. `AddPostgresDbContext<TDbContext>` registers the first, and `AddCoreServices()` registers the other two.

## Repositories

`EfRepositoryBase<TDbContext, TEntity, TKey>` implements `IRepository<TEntity, TKey>` over `DbSet<TEntity>`. `TEntity` must implement `Squirrel.Abstractions.Domain.IEntity<TKey>`. Concrete types:

| Type | Key type |
| --- | --- |
| `EfRepository<TDbContext, TEntity, TKey>` | Any `TKey` |
| `EfRepository<TDbContext, TEntity>` | `Guid` |

Both take the context and an `ISieveProcessor` (registered by `AddCoreServices()`).

> [!NOTE]
> `IRepository<TEntity>` in the abstractions fixes the key to `long`, while `EfRepository<TDbContext, TEntity>` fixes it to `Guid`. They do not match. For `long` keys use `EfRepository<TDbContext, TEntity, long>`.

### Read operations

| Method | Notes |
| --- | --- |
| `FindByIdAsync(id)` | `SingleOrDefaultAsync` by `Id`. |
| `FindOneAsync(predicate)` | `SingleOrDefaultAsync`; throws if more than one row matches. |
| `FindAsync(predicate)` | Returns all matches as `IReadOnlyList<TEntity>`. |
| `GetAllAsync()` | Loads every row. Avoid on large tables. |
| `GetAllAsync(ISpecification<TEntity>)`, `GetAllAsync<TResult>(ISpecification<TEntity, TResult>)` | Ardalis specification, with `PostProcessingAction` applied when set. |
| `FirstOrDefaultAsync(spec)`, `SingleOrDefaultAsync(spec)` | Specification variants, projected and unprojected. |
| `CountAsync()`, `CountAsync(spec)` | Total or filtered count. |
| `AnyAsync(predicate)`, `AnyAsync(spec)` | The specification overload evaluates criteria only. |
| `ProjectBy(projection, sort, predicate)` | Returns an `IQueryable<TResult>` for further composition. |
| `GetByPageFilter(...)` | Applies Sieve filtering and paging, returns `IPageList<TEntity>` or `IPageList<TResult>` with a projection. |

### Write operations

| Method | Notes |
| --- | --- |
| `AddAsync(entity)` | Adds to the set. Nothing is saved yet. |
| `UpdateAsync(entity)` | Sets the entry state to `Modified`, which marks every property as changed. |
| `DeleteAsync(entity)`, `DeleteRangeAsync(entities)` | `DbSet.Remove`. |
| `DeleteAsync(predicate)` | Loads matching rows into memory, then removes them. |
| `DeleteByIdAsync(id)` | Throws `Squirrel.Core.Exception.NotFoundException` when the row does not exist. |

No repository method saves. Pair it with the unit of work. See [Exceptions](/guide/modules/core/exceptions) for the exception hierarchy.

### Writing a repository

```csharp
using Squirrel.Core.Persistence.EfCore;
using Sieve.Services;

namespace Shop.Orders.Data;

public interface IOrderRepository : IRepository<Order, long>
{
    Task<IReadOnlyList<Order>> FindOpenForCustomerAsync(long customerId, CancellationToken ct = default);
}

public class OrderRepository(OrdersDbContext db, ISieveProcessor sieve)
    : EfRepositoryBase<OrdersDbContext, Order, long>(db, sieve), IOrderRepository
{
    public Task<IReadOnlyList<Order>> FindOpenForCustomerAsync(long customerId, CancellationToken ct = default) =>
        FindAsync(o => o.CustomerId == customerId && o.Status == OrderStatus.Open, ct);
}
```

`AddPostgresDbContext` scans the assemblies you pass (or the calling assembly) for concrete classes assignable to `IRepository<,>` and registers them as their interfaces and as themselves with a transient lifetime.

## Interceptors

All interceptors derive from `Microsoft.EntityFrameworkCore.Diagnostics.SaveChangesInterceptor` and run before the write.

| Interceptor | Applies to | Effect |
| --- | --- | --- |
| `AuditInterceptor` | `IHaveAudit`, `IHaveCreator` | Sets `LastModified` and `LastModifiedBy` on modified entries, `Created` and `CreatedBy` on added entries. |
| `SoftDeleteInterceptor` | `IHaveSoftDelete` | Sets `IsDeleted = false` on added entries. For deleted entries, switches the state to `Modified` and sets `IsDeleted = true`. |
| `ConcurrencyInterceptor` | `IAggregateBase` that also implements `IHaveAggregateVersion` | If the aggregate has uncommitted events, sets `OriginalVersion` to its current value plus one. |
| `AggregatesDomainEventsStorageInterceptor` | `IAggregateBase` entries that are added, modified or deleted | Moves each aggregate's events into `IAggregatesDomainEventsRequestStorage`. |
| `GuidIdGeneratorInterceptor` | `Squirrel.Core.Domain.Entity` | For added entries with `Id.Value <= 0`, assigns `EntityId.Of(SnowFlakIdGenerator.NewId())`. Despite the name, it generates long snowflake IDs, not GUIDs. |

> [!WARNING]
> `AuditInterceptor` uses `DateTime.Now` (local time, not UTC) and writes the constant `1` for `CreatedBy` and `LastModifiedBy`. The source marks the current user lookup as a TODO. Replace it with your own interceptor if you need real user IDs or UTC timestamps.

### Attaching interceptors

`AddPostgresDbContext<TDbContext>` registers `ConcurrencyInterceptor`, `AuditInterceptor`, `SoftDeleteInterceptor` and `AggregatesDomainEventsStorageInterceptor` as singletons under `ISaveChangesInterceptor`, then adds `sp.GetServices<IInterceptor>()` to the options. Microsoft's container matches the exact registered service type, so a registration under `ISaveChangesInterceptor` is not returned for `IInterceptor`. Unless you also register the interceptors as `IInterceptor`, they are not attached. `GuidIdGeneratorInterceptor` is not registered by the Postgres package at all.

Attach them yourself through the `dbContextBuilder` callback, which runs last:

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    connectionStringName: "ordersdb",
    dbContextBuilder: options => options.AddInterceptors(
        new AuditInterceptor(),
        new SoftDeleteInterceptor(),
        new ConcurrencyInterceptor()));
```

`AggregatesDomainEventsStorageInterceptor` needs the scoped `IAggregatesDomainEventsRequestStorage`, so resolve it from the service provider with `AddDbContext` overloads that receive `IServiceProvider` if you need it. Confirm with a test (see Testing) that your interceptors run.

### Ordering with the unit of work

`EfUnitOfWork` dequeues events before calling `SaveChangesAsync`. When the per-request storage is empty, `DomainEventAccessor` falls back to `EfDbContextBase.DequeueUncommittedDomainEvents()`, which empties the aggregates. By the time `ConcurrencyInterceptor` runs, `GetUncommittedDomainEvents()` is empty, so it does not bump `OriginalVersion` in that flow. This follows from reading the code and is not covered by a test in the repository. If you depend on version increments, assert them in your own tests.

## Strongly typed ID converters

`AggregateId<TId>` and `EntityId<TId>` are records that wrap a primitive. EF Core needs a converter to store them as the primitive. Replace the model's `IValueConverterSelector` with `StronglyTypedIdValueConverterSelector<TId>` and the converters are chosen automatically:

| Type | Role |
| --- | --- |
| `StronglyTypedIdValueConverterSelector<TId>` | Extends `ValueConverterSelector`. For a model type assignable to `AggregateId<TId>` or `EntityId<TId>`, yields `AggregateIdValueConverter<,>` or `EntityIdValurConverter<,>`. Results are cached in a `ConcurrentDictionary`. |
| `AggregateIdValueConverter<TAggregateId, TId>` | Maps `id.Value` to the primitive, and back by calling the protected or private constructor through reflection. |
| `EntityIdValurConverter<TEntityId, TId>` | The same for `EntityId<TId>`. The class name contains the typo `Valur`. |

The ID record must expose a non-public constructor taking the primitive, as `AggregateId` and `EntityId` do.

```csharp
builder.AddPostgresDbContext<OrdersDbContext>("ordersdb");
// Inside the provider package: options.ReplaceService<IValueConverterSelector, StronglyTypedIdValueConverterSelector<long>>();
```

`AddPostgresDbContext` and `DbContextDesignFactoryBase` both use `StronglyTypedIdValueConverterSelector<long>`. For a custom context, call it yourself:

```csharp
options.ReplaceService<IValueConverterSelector, StronglyTypedIdValueConverterSelector<Guid>>();
```

## Column constants

`EfConstants` holds shared strings and sizes for mapping: `UuidGenerator` (`uuid-ossp`), `UuidAlgorithm` (`uuid_generate_v4()`), `DateAlgorithm` (`now()`), the `ColumnTypes` class (`PriceDecimal` as `decimal(18,2)`, `TinyText` through `ExtraLongText` as `varchar(15)` to `varchar(500)`), and the `Lenght` class (sic) with `Tiny` 15, `Short` 25, `Normal` 50, `Medium` 50, `Long` 250, `ExtraLong` 500. `Lenght.Medium` equals `Normal`, whereas `ColumnTypes.MediumText` is `varchar(100)`.

## Using it in a handler

```csharp
using Mediator;
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Persistence.EfCore;

namespace Shop.Orders.Features;

public record PlaceOrder(long CustomerId, IReadOnlyList<OrderLine> Lines) : ITxCommand<long>;

public class PlaceOrderHandler(IEfUnitOfWork<OrdersDbContext> uow, IOrderRepository orders)
    : ICommandHandler<PlaceOrder, long>
{
    public async ValueTask<long> Handle(PlaceOrder command, CancellationToken ct)
    {
        var order = Order.Place(command.CustomerId, command.Lines);

        await orders.AddAsync(order, ct);
        await uow.SaveChangesAsync(ct); // publishes domain events, then writes rows

        return order.Id;
    }
}
```

Because `PlaceOrder` is an `ITxCommand<long>`, `EfTxBehavior` wraps the handler in a transaction. The handler saves, and the behavior commits.

## Testing

- Core references `Microsoft.EntityFrameworkCore.InMemory`, so a context derived from `EfDbContextBase` can run against it with `UseInMemoryDatabase`. The in-memory provider ignores transactions and does not enforce row versions, so use a real database for concurrency tests.
- Construct `EfUnitOfWork<TDbContext>` directly with `NullDomainEventsAccessor` and a stub `IDomainEventPublisher` to isolate persistence logic. See [Events](/guide/modules/core/events).
- To check that an interceptor is attached, add an entity implementing `IHaveAudit`, save it and assert `Created` is set.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Rows are not written after a command | The handler never called `SaveChangesAsync`. `EfTxBehavior` only commits. |
| `NullReferenceException` from `CommitTransactionAsync` | No transaction was begun on the context. |
| `Created` or `IsDeleted` never change | The interceptors are not attached (see Attaching interceptors). |
| Soft deleted rows still appear | The entity does not implement `IHaveSoftDelete`, or `base.OnModelCreating` ran before the entity was configured. Use `IgnoreQueryFilters()` deliberately when you need them. |
| Domain event handler never runs | No unit of work, `ITxRequest` behavior or storage interceptor dequeued the events. |
| `InvalidOperationException` mapping an ID type | `StronglyTypedIdValueConverterSelector<TId>` is not set, or its `TId` differs from the ID's primitive type. |
| `FindOneAsync` throws | More than one row matched. It uses `SingleOrDefaultAsync`. |

## Usage scenarios

### Local development with an in-memory database

Use this for unit tests and quick prototypes where no database is available. Transactions are not enforced by the provider.

```csharp
var services = new ServiceCollection();

services.AddDbContext<OrdersDbContext>(o => o.UseInMemoryDatabase("orders-tests"));
services.AddScoped<IDbFacadeResolver>(sp => sp.GetRequiredService<OrdersDbContext>());
services.AddScoped<IDomainEventContext>(sp => sp.GetRequiredService<OrdersDbContext>());
services.AddScoped<IEfUnitOfWork<OrdersDbContext>, EfUnitOfWork<OrdersDbContext>>();
```

Why this configuration: nothing is persisted, setup is a few lines, and `IDomainEventContext` resolves to the context so events are dequeued from tracked aggregates. There are no Squirrel options and no environment variables for this layer.

### Production with Postgres and transactional commands

Use this for a normal service with PostgreSQL. `appsettings.json`:

```json
{
  "ConnectionStrings": {
    "ordersdb": "Host=db;Database=orders;Username=app;Password=secret"
  }
}
```

The equivalent environment variable is `ConnectionStrings__ordersdb`. Registration:

```csharp
builder.AddCoreServices();
builder.AddPostgresDbContext<OrdersDbContext>(
    "ordersdb",
    dbContextBuilder: o => o.AddInterceptors(new AuditInterceptor(), new ConcurrencyInterceptor()));

builder.Services.AddMediator(o => o.PipelineBehaviors = [typeof(EfTxBehavior<,>)]);
```

Why this configuration: the Postgres provider adds retry on failure, so `EfTxBehavior` and its execution strategy re-run the whole command safely. Handlers must be idempotent inside the block. See [EF Core Postgres](/guide/modules/persistence-efcore-postgres).

### Soft delete, audit columns and optimistic concurrency

Use this when records must never be physically removed and concurrent edits must be detected.

```csharp
public class Customer : Aggregate, IHaveAudit, IHaveSoftDelete, IHaveAggregateVersion
{
    public string Name { get; private set; } = default!;

    public DateTime? LastModified { get; private set; }
    public int? LastModifiedBy { get; private set; }
    public long OriginalVersion { get; private set; }
}
```

Attach `AuditInterceptor`, `SoftDeleteInterceptor` and `ConcurrencyInterceptor` as shown earlier, and let `EfDbContextBase.OnModelCreating` add the `IsDeleted` filter and row version. Why this configuration: `repository.DeleteAsync(customer)` becomes an `UPDATE`, and normal queries hide the row. Trade-off: the audit user is the constant `1` until you replace the interceptor, and the version increment depends on the event ordering described above.

### Explicit transaction in a background job

Use this where there is no Mediator request, such as a hosted service that moves data between tables.

```csharp
public class ArchiveJob(IEfUnitOfWork<OrdersDbContext> uow)
{
    public Task RunAsync(CancellationToken ct) =>
        uow.ExecuteTransactionalAsync(async () =>
        {
            var old = await uow.Set<Order>().Where(o => o.Status == OrderStatus.Closed).ToListAsync(ct);
            uow.Set<Order>().RemoveRange(old);
            await uow.DbContext.SaveChangesAsync(ct);
        }, ct);
}
```

Why this configuration: `ExecuteTransactionalAsync` wraps the block in an execution strategy and a transaction, and rolls back if it throws. It does not save by itself, and calling `DbContext.SaveChangesAsync` directly bypasses the event publishing done by `EfUnitOfWork.SaveChangesAsync`. Call `uow.SaveChangesAsync` instead when the entities carry domain events.

### Guid identifiers with strongly typed IDs

Use this when your IDs are GUID-based records rather than snowflake longs.

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    "ordersdb",
    dbContextBuilder: o => o.ReplaceService<IValueConverterSelector, StronglyTypedIdValueConverterSelector<Guid>>());
```

Why this configuration: the dbContextBuilder callback runs after the package's own `ReplaceService` call for `long`, so the `Guid` selector wins. Your ID types must derive from `AggregateId<Guid>` or `EntityId<Guid>`. `GuidIdGeneratorInterceptor` only handles `Entity` with long IDs, so generate GUIDs in your factory methods.

## Next steps

- [Domain modeling](/guide/modules/core/domain-modeling) explains aggregates, entities and identifiers.
- [Events](/guide/modules/core/events) covers how domain events reach handlers.
- [Commands and queries](/guide/modules/core/commands-and-queries) shows `ITxCommand` and the pipeline.
- [EF Core Postgres](/guide/modules/persistence-efcore-postgres) wires the provider and registration.
