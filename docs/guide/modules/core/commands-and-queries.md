---
title: Commands and queries
description: Command bus, async command bus, query bus, handler base classes, paging types and pipeline behaviors in Squirrel.Core (package Squirrel.CoreKit).
---

# Commands and queries

The command and query side of `Squirrel.Core` is a thin layer over the [Mediator](https://github.com/martinothamar/Mediator) source generator library. It gives the application one entry point for state changes (`ICommandBus`), one for reads (`IQueryBus`), abstract handler base classes, paging types, and two ready-made pipeline behaviors for logging and diagnostics. The types live in the namespaces `Squirrel.Core.Commands`, `Squirrel.Core.Queries`, `Squirrel.Core.Paging` and `Squirrel.Core.Pipelines`; the contracts they implement live in `Squirrel.Abstractions.Commands`, `Squirrel.Abstractions.Queries` and `Squirrel.Abstractions.Core.Paging`.

## At a glance

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions`)
- Namespaces: `Squirrel.Core.Commands`, `Squirrel.Core.Queries`, `Squirrel.Core.Paging`, `Squirrel.Core.Pipelines`, `Squirrel.Core.Commands.Diagnostics`, `Squirrel.Core.Queries.Diagnostics`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: `builder.AddCoreServices()` registers `ICommandBus`, `IAsyncCommandBus`, `IQueryBus` and `ISieveProcessor`. The application registers Mediator itself with `AddMediator`.
- Key types: `CommandBus`, `AsyncCommandBus`, `CommandHandler<TCommand>`, `CommandHandler<TCommand, TResponse>`, `InternalCommand`, `QueryBus`, `QueryHandler<TQuery, TResponse>`, `PageQuery<TResponse>`, `PageRequest`, `PageList<T>`, `ListResultModel<T>`, `LoggingBehavior<TRequest, TResponse>`, `DiagnosticsPipelineBehavior<TRequest, TResponse>`

> [!NOTE]
> The existing [Core](/guide/modules/core) page uses `Squirrel.Core` as the package name. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id to install.

## Why separate commands from queries

A command expresses an intent to change state ("place this order") and may fail for business reasons. A query asks a question and must not change anything. Keeping them as distinct message types has practical consequences:

- Cross-cutting behavior can be attached per kind. Commands get transactions and invalidation, queries get caching. Squirrel marks commands with `ICommandBase` and queries with `IQueryBase`, and the diagnostics behavior uses those markers to decide what to measure.
- Handlers stay small: one request type, one handler, one reason to change.
- The read side can be optimized independently (projections, caches, a different store) without touching write logic.

See [CQRS and the pipeline](/guide/concepts/cqrs-and-pipeline) for the wider picture. This page covers the concrete types.

## How a request flows

```mermaid
flowchart LR
    A["Endpoint or service"] --> B["ICommandBus / IQueryBus"]
    B --> C["IMediator.Send"]
    C --> D["Pipeline behaviors"]
    D --> E["Handler"]
    E --> D
    D --> C
```

`CommandBus` and `QueryBus` hold no logic of their own. They forward to `IMediator`, so everything that happens between the call and the handler is decided by the Mediator pipeline you configure.

```mermaid
sequenceDiagram
    participant Caller
    participant Bus as CommandBus
    participant Med as IMediator
    participant Diag as DiagnosticsPipelineBehavior
    participant H as CreateProductHandler
    Caller->>Bus: SendAsync(command)
    Bus->>Med: Send(command)
    Med->>Diag: Handle(message, ct, next)
    Diag->>Diag: StartExecuting (active and total counters)
    Diag->>H: next(message, ct)
    H-->>Diag: response
    Diag->>Diag: FinishExecuting (duration, success counter)
    Diag-->>Caller: response
```

## Contracts

The contracts are defined in `Squirrel.Abstractions` and re-used here. All of them extend Mediator interfaces, so a handler is also a regular Mediator handler.

| Type | Namespace | Extends | Purpose |
| --- | --- | --- | --- |
| `ICommand` | `Squirrel.Abstractions.Commands` | `ICommand<Unit>` | Command without a return value. |
| `ICommand<TResponse>` | `Squirrel.Abstractions.Commands` | `IRequest<TResponse>`, `ICommandBase` | Command that returns `TResponse` (`notnull`). |
| `ITxCommand`, `ITxCommand<T>` | `Squirrel.Abstractions.Commands` | `ICommand<T>`, `ITxRequest` | Command that should run inside a transaction behavior. |
| `IInternalCommand` | `Squirrel.Abstractions.Commands` | `ICommand` | Command stored and executed later. Members: `InternalCommandId`, `OccurredOn`, `Type`. |
| `IAsyncCommand` | `Squirrel.Abstractions.Commands` | `IMessage` | Command sent to another service as a message. Members: `MessageId`, `Created`. |
| `ICommandHandler<TCommand>` | `Squirrel.Abstractions.Commands` | `ICommandHandler<TCommand, Unit>` | Handler for a command without a result. |
| `ICommandHandler<TCommand, TResponse>` | `Squirrel.Abstractions.Commands` | `IRequestHandler<TCommand, TResponse>` | Handler for a command with a result. |
| `IQuery<TResponse>` | `Squirrel.Abstractions.Queries` | `IRequest<TResponse>`, `IQueryBase` | Read request. |
| `IStreamQuery<T>` | `Squirrel.Abstractions.Queries` | `IStreamRequest<T>`, `IStreamQueryBase` | Read request that yields items as an `IAsyncEnumerable<T>`. |
| `IPageQuery<TResponse>` | `Squirrel.Abstractions.Queries` | `IPageRequest`, `IQuery<TResponse>` | Query carrying paging, filter and sort input. |
| `IItemQuery<TId, TResponse>` | `Squirrel.Abstractions.Queries` | `IQuery<TResponse>` | Query for one item by `TId` (a struct), with an `Includes` list. |
| `IQueryHandler<TQuery, TResponse>` | `Squirrel.Abstractions.Queries` | `IRequestHandler<TQuery, TResponse>` | Query handler. |
| `IStreamQueryHandler<TQuery, TResponse>` | `Squirrel.Abstractions.Queries` | `IStreamRequestHandler<TQuery, TResponse>` | Stream query handler. |

> [!IMPORTANT]
> Mediator defines its own `ICommand`, `ICommand<T>`, `IQuery<T>` and `IStreamQuery<T>`. If a file has both `using Mediator;` and `using Squirrel.Abstractions.Commands;` the names are ambiguous. Import only the Squirrel namespaces and refer to `Mediator.Unit` by its full name, as the samples below do.

## Registering the buses

`AddCoreServices()` (see [Core](/guide/modules/core)) calls the internal `AddCommandBus()` and `AddQueryBus()` methods. They register:

| Service | Implementation | Lifetime |
| --- | --- | --- |
| `ICommandBus` | `CommandBus` | Transient |
| `IAsyncCommandBus` | `AsyncCommandBus` | Transient |
| `ICommandScheduler` | `NullCommandScheduler` | Transient |
| `IQueryBus` | `QueryBus` | Transient |
| `CommandHandlerActivity`, `CommandHandlerMetrics` | same | Transient |
| `QueryHandlerActivity`, `QueryHandlerMetrics` | same | Transient |
| `ISieveProcessor` | `ApplicationSieveProcessor` | Scoped (`TryAdd`, an existing registration wins) |

`AddCoreServices()` also registers `NullMediator` as `IMediator` with `TryAddScoped`. `NullMediator` throws `NotImplementedException` from every method, so it only acts as a placeholder. Your application must register the real Mediator, and it must do so before `AddCoreServices()` runs, or `TryAdd` keeps the placeholder:

```csharp
using Squirrel.Core.Extensions;
using Squirrel.Core.Pipelines;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors =
    [
        typeof(DiagnosticsPipelineBehavior<,>),
        typeof(LoggingBehavior<,>),
    ];
    options.StreamPipelineBehaviors = [typeof(StreamLoggingBehavior<,>)];
});

builder.AddCoreServices();
```

> [!WARNING]
> Squirrel.Core does not register any pipeline behavior for you, including its own `LoggingBehavior` and `DiagnosticsPipelineBehavior`. Without the `PipelineBehaviors` array (or an open generic `IPipelineBehavior<,>` registration), no logging or metrics are produced.

Mediator discovers handlers at compile time, in the assembly that calls `AddMediator`. Handlers in other assemblies need the Mediator generator configuration described in its documentation. The order of the `PipelineBehaviors` array decides which behavior wraps which; check the Mediator documentation for which end of the array is outermost before relying on it.

## Commands

### Defining a command

A command is a record that implements `ICommand` (no result) or `ICommand<TResponse>`:

```csharp
using Squirrel.Abstractions.Commands;

namespace Orders.Application.Products;

public sealed record CreateProduct(string Name, decimal Price) : ICommand<Guid>;

public sealed record DiscontinueProduct(Guid ProductId) : ICommand;
```

Use `ITxCommand` or `ITxCommand<T>` when the request should be wrapped by a transaction behavior such as `EfTxBehavior` (see [Persistence](/guide/modules/core/persistence)):

```csharp
public sealed record PlaceOrder(Guid CustomerId, IReadOnlyList<Guid> ProductIds) : ITxCommand<Guid>;
```

### Writing a handler

`CommandHandler<TCommand>` and `CommandHandler<TCommand, TResponse>` are abstract classes in `Squirrel.Core.Commands`. They implement the Mediator `Handle` method and call a protected `HandleCommandAsync` that you override. The two shapes:

| Base class | Constraint | Override | Returns |
| --- | --- | --- | --- |
| `CommandHandler<TCommand>` | `TCommand : ICommand` | `HandleCommandAsync(TCommand, CancellationToken)` | `ValueTask<Unit>` |
| `CommandHandler<TCommand, TResponse>` | `TCommand : ICommand<TResponse>`, `TResponse : notnull` | `HandleCommandAsync(TCommand, CancellationToken)` | `ValueTask<TResponse>` |

```csharp
using Squirrel.Core.Commands;

namespace Orders.Application.Products;

public sealed class CreateProductHandler(ProductsDbContext db) : CommandHandler<CreateProduct, Guid>
{
    protected override async ValueTask<Guid> HandleCommandAsync(
        CreateProduct command,
        CancellationToken cancellationToken
    )
    {
        var product = new Product(Guid.NewGuid(), command.Name, command.Price);
        db.Products.Add(product);
        await db.SaveChangesAsync(cancellationToken);
        return product.Id;
    }
}

public sealed class DiscontinueProductHandler(ProductsDbContext db) : CommandHandler<DiscontinueProduct>
{
    protected override async ValueTask<Mediator.Unit> HandleCommandAsync(
        DiscontinueProduct command,
        CancellationToken cancellationToken
    )
    {
        var product = await db.Products.FindAsync([command.ProductId], cancellationToken)
            ?? throw new InvalidOperationException($"Product {command.ProductId} was not found.");

        product.Discontinue();
        await db.SaveChangesAsync(cancellationToken);
        return Mediator.Unit.Value;
    }
}
```

> [!NOTE]
> The base classes are optional. A class that implements `ICommandHandler<TCommand, TResponse>` directly works the same way. The base class only fixes the method name and keeps handlers uniform.

### Sending a command: ICommandBus

`ICommandBus` (implemented by `CommandBus`) has four members and inherits `SendExternalAsync` from `IAsyncCommandBus`:

| Member | Behavior |
| --- | --- |
| `Task<TResult> SendAsync<TResult>(ICommand<TResult>, CancellationToken)` | Calls `IMediator.Send` and returns the handler result. `TResult : notnull`. |
| `Task SendAsync(ICommand, CancellationToken)` | Calls `IMediator.Send` for a command without a result. |
| `Task ScheduleAsync(IInternalCommand, CancellationToken)` | Hands the command to `IMessagePersistenceService.AddInternalMessageAsync`. |
| `Task ScheduleAsync(IInternalCommand[], CancellationToken)` | Calls the single-item overload for each command in order. |

```csharp
using Squirrel.Abstractions.Commands;

public sealed class ProductService(ICommandBus commandBus)
{
    public Task<Guid> CreateAsync(string name, decimal price, CancellationToken ct) =>
        commandBus.SendAsync(new CreateProduct(name, price), ct);

    public Task DiscontinueAsync(Guid id, CancellationToken ct) =>
        commandBus.SendAsync(new DiscontinueProduct(id), ct);
}
```

### Internal commands and scheduling

An internal command is a command that is stored first and executed later, typically from the outbox processor, so that follow-up work in the same service survives a crash. `InternalCommand` is an abstract record in `Squirrel.Core.Commands` that implements `IInternalCommand`:

| Property | Type | Value |
| --- | --- | --- |
| `InternalCommandId` | `Guid` | `Guid.NewGuid()` at construction, protected setter. |
| `OccurredOn` | `DateTime` | `DateTime.Now` at construction (local time), protected setter. |
| `Type` | `string` | `TypeMapper.AddFullTypeName(GetType())`, the full type name used when the command is deserialized. |

```csharp
using Squirrel.Core.Commands;

public sealed record SendOrderConfirmation(Guid OrderId) : InternalCommand;
```

```csharp
await commandBus.ScheduleAsync(new SendOrderConfirmation(orderId), ct);
```

> [!WARNING]
> `AddCoreServices()` registers `NullMessagePersistenceService` with `TryAddScoped`. Its `AddInternalMessageAsync` and `AddPublishMessageAsync` return `Task.CompletedTask`, so `ScheduleAsync` and `SendExternalAsync` do nothing until a persistence module replaces `IMessagePersistenceService`. See [Messaging](/guide/modules/core/messaging).

`ICommandScheduler` (delayed and recurring scheduling by cron expression) is also registered, but only as `NullCommandScheduler`, whose methods are all no-ops. `ICommandBus.ScheduleAsync` does not use it. To schedule at a time or on a cron expression you need a module that provides a real `ICommandScheduler`.

### Cross-service commands: IAsyncCommandBus

`AsyncCommandBus.SendExternalAsync<TCommand>(command, ct)` is for commands that another service must process. It does not call Mediator. It:

1. Reads the correlation id from `IMessageMetadataAccessor`.
2. Uses `command.MessageId` as the causation id.
3. Wraps the command in a message envelope with `MessageEnvelopeFactory.From`.
4. Stores it through `IMessagePersistenceService.AddPublishMessageAsync`, so it leaves the process through the outbox.

`TCommand` must be a class implementing `IAsyncCommand` (`MessageId`, `Created`):

```csharp
using Squirrel.Abstractions.Commands;

public sealed record ReserveStock(Guid OrderId, Guid ProductId, int Quantity) : IAsyncCommand
{
    public Guid MessageId { get; init; } = Guid.NewGuid();
    public DateTime Created { get; init; } = DateTime.UtcNow;
}

await asyncCommandBus.SendExternalAsync(new ReserveStock(orderId, productId, 2), ct);
```

`CommandBus` derives from `AsyncCommandBus`, so injecting `ICommandBus` gives you `SendExternalAsync` too.

## Queries

### Defining a query

```csharp
using Squirrel.Abstractions.Queries;

namespace Orders.Application.Products;

public sealed record ProductDto(Guid Id, string Name, decimal Price);

public sealed record GetProductById(Guid Id) : IQuery<ProductDto?>;
```

> [!NOTE]
> `IQuery<TResponse>` requires `TResponse : notnull`. With nullable reference types enabled, `ProductDto?` is the same type for the constraint, but the handler may return `null` at runtime. Prefer a result that cannot be missing, such as a list or a dedicated not-found exception (see [Exceptions](/guide/modules/core/exceptions)).

### Writing a handler

`QueryHandler<TQuery, TResponse>` mirrors the command base class: it implements `Handle` and calls the protected abstract `HandleQueryAsync(TQuery, CancellationToken)`, returning `ValueTask<TResponse>`.

```csharp
using Squirrel.Core.Queries;
using Microsoft.EntityFrameworkCore;

public sealed class GetProductByIdHandler(ProductsDbContext db) : QueryHandler<GetProductById, ProductDto?>
{
    protected override async ValueTask<ProductDto?> HandleQueryAsync(
        GetProductById query,
        CancellationToken cancellationToken
    ) =>
        await db.Products
            .AsNoTracking()
            .Where(p => p.Id == query.Id)
            .Select(p => new ProductDto(p.Id, p.Name, p.Price))
            .SingleOrDefaultAsync(cancellationToken);
}
```

### Sending a query: IQueryBus

`QueryBus` has two `SendAsync` overloads:

| Member | Behavior |
| --- | --- |
| `ValueTask<TResponse> SendAsync<TResponse>(IQuery<TResponse>, CancellationToken)` | Calls `IMediator.Send`. |
| `IAsyncEnumerable<TResponse> SendAsync<TResponse>(IStreamQuery<TResponse>, CancellationToken)` | Calls `IMediator.CreateStream` and returns the stream. |

```csharp
var product = await queryBus.SendAsync(new GetProductById(id), ct);
```

### Stream queries

A stream query yields results one by one, which suits exports and large result sets that should not be buffered:

```csharp
public sealed record StreamProducts : IStreamQuery<ProductDto>;

public sealed class StreamProductsHandler(ProductsDbContext db) : IStreamQueryHandler<StreamProducts, ProductDto>
{
    public async IAsyncEnumerable<ProductDto> Handle(
        StreamProducts request,
        [EnumeratorCancellation] CancellationToken cancellationToken
    )
    {
        await foreach (var p in db.Products.AsNoTracking().AsAsyncEnumerable().WithCancellation(cancellationToken))
        {
            yield return new ProductDto(p.Id, p.Name, p.Price);
        }
    }
}

await foreach (var item in queryBus.SendAsync(new StreamProducts(), ct))
{
    Console.WriteLine(item.Name);
}
```

Squirrel.Core provides no base class for stream handlers; implement `IStreamQueryHandler<TQuery, TResponse>` directly. `DiagnosticsPipelineBehavior` only wraps request/response messages, so stream queries get no metrics; `StreamLoggingBehavior` covers logging.

## Paging

### PageRequest and PageQuery

`Squirrel.Core.Paging.PageRequest` is the input record for paged reads. `PageQuery<TResponse>` (in `Squirrel.Core.Queries`) derives from it and implements `IPageQuery<TResponse>`, so a paged query is a record that inherits from `PageQuery<TResponse>`.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `PageNumber` | `int` | `1` | One-based page index. |
| `PageSize` | `int` | `10` | Items per page. |
| `Filters` | `string?` | `null` | Sieve filter expression. |
| `SortOrder` | `string?` | `null` | Sieve sort expression. |

All four are `init` properties. `PageRequest` also has a `Deconstruct(out pageNumber, out pageSize, out filters, out sortOrder)` method.

```csharp
using Squirrel.Core.Queries;

public sealed record GetProductsPage : PageQuery<IPageList<ProductDto>>;
```

### PageList: the repository-facing result

`Squirrel.Core.Paging.PageList<T>` is a record implementing `IPageList<T>`; `T : class`. Its constructor takes `Items`, `PageNumber`, `PageSize` and `TotalCount`. Derived members:

| Member | Definition |
| --- | --- |
| `CurrentPageSize` | `Items.Count` |
| `CurrentStartIndex` | `0` when `TotalCount` is 0, otherwise `(PageNumber - 1) * PageSize + 1` |
| `CurrentEndIndex` | `0` when `TotalCount` is 0, otherwise `CurrentStartIndex + CurrentPageSize - 1` |
| `TotalPages` | `ceil(TotalCount / PageSize)` |
| `HasPrevious` | `PageNumber > 1` |
| `HasNext` | `PageNumber < TotalPages` |
| `Create(items, pageNumber, pageSize, totalItems)` | Static factory. |
| `Empty` | Static empty page (page 0, size 0, total 0). |
| `MapTo<TR>(Func<T, TR>)` | Projects the items into another page with the same counters; returns `IPageList<TR>`. |

### ListResultModel: the API-facing result

`Squirrel.Core.Queries.ListResultModel<T>` is a plain record for responses that leave the application layer: `ListResultModel<T>(IList<T> Items, long TotalItems, int Page, int PageSize)`.

| Member | Behavior |
| --- | --- |
| `Create(items, totalItems = 0, page = 1, pageSize = 20)` | Static factory. Note the defaults differ from `PageRequest` (page size 20 versus 10). |
| `Empty` | Empty list, all counters 0. |
| `Map<U>(Func<T, U>)` | Maps the items and keeps `TotalItems`, `Page` and `PageSize`. |

Unlike `PageList<T>`, `ListResultModel<T>` has no `class` constraint on `T` beyond `notnull`, and no derived properties such as `TotalPages`.

### Applying a page request to a queryable

`Squirrel.Core.Extensions.QueryableExtensions.ApplyPagingAsync` turns an `IQueryable<TEntity>` and an `IPageRequest` into an `IPageList<T>`. It is provider-neutral (the repositories for EF Core and Mongo use it or a Mongo counterpart). The two overloads:

| Overload | Extra parameters | Result |
| --- | --- | --- |
| `ApplyPagingAsync<TEntity, TSortKey>` | `sortExpression = null`, `predicate = null`, `cancellationToken` | `IPageList<TEntity>` |
| `ApplyPagingAsync<TEntity, TResult, TSortKey>` | `projectionFunc`, `sortExpression`, `predicate = null`, `cancellationToken` | `IPageList<TResult>` |

Order of work: apply `predicate`, apply `sortExpression` as `OrderByDescending`, build a Sieve model from `PageSize`, `PageNumber`, `SortOrder` and `Filters`, count the filtered rows, then apply only the pagination step and materialize.

```csharp
using Squirrel.Abstractions.Core.Paging;
using Squirrel.Core.Extensions;
using Squirrel.Core.Queries;
using Sieve.Services;

public sealed class GetProductsPageHandler(ProductsDbContext db, ISieveProcessor sieve)
    : QueryHandler<GetProductsPage, IPageList<ProductDto>>
{
    protected override async ValueTask<IPageList<ProductDto>> HandleQueryAsync(
        GetProductsPage query,
        CancellationToken cancellationToken
    )
    {
        var page = await db.Products
            .AsNoTracking()
            .ApplyPagingAsync(query, sieve, p => p.CreatedAt, cancellationToken: cancellationToken);

        return page.MapTo(p => new ProductDto(p.Id, p.Name, p.Price));
    }
}
```

A request such as `GET /products?PageNumber=2&PageSize=25&Filters=Price>10&SortOrder=-Price` maps straight onto the query record. Sieve expects the filtered and sorted properties to be marked with `[Sieve(CanFilter = true, CanSort = true)]` or mapped through a Sieve configuration; see the [Sieve documentation](https://github.com/Biarity/Sieve) for syntax and operators.

> [!WARNING]
> `ApplyPagingAsync` is declared `async` and accepts a `CancellationToken`, but it counts and materializes with synchronous `Count()` and `ToList()` and does not observe the token. It blocks the calling thread for the duration of the database calls. Keep that in mind on high-throughput endpoints.

### ApplicationSieveProcessor

`ApplicationSieveProcessor` subclasses `Sieve.Services.SieveProcessor`. It offers the four standard constructor shapes (options only, with custom sort methods, with custom filter methods, with both) and overrides `MapProperties` to call `ApplyConfigurationsFromAssembly(Assembly.GetCallingAssembly())`, which loads fluent Sieve configurations. `AddCoreServices()` registers it with `TryAddScoped`, so you can register your own `ISieveProcessor` first to replace it. Sieve options bind through `IOptions<SieveOptions>`; Core does not bind them from a configuration section itself, so configure them yourself (see the usage scenarios).

## Pipeline behaviors

Both behaviors are Mediator `IPipelineBehavior<TRequest, TResponse>` implementations in `Squirrel.Core.Pipelines`. They are not registered automatically.

### LoggingBehavior and StreamLoggingBehavior

`LoggingBehavior<TRequest, TResponse>` logs through `ILogger<LoggingBehavior<TRequest, TResponse>>`:

1. Information: request type name and response type name, before the handler runs.
2. After the handler returns: information with the elapsed whole seconds, or a warning when more than 3 whole seconds elapsed (so the warning appears from 4 seconds on).
3. Information: "Handled" with the request type name.

Constraints: `TRequest : IRequest<TResponse>` and `TResponse : class`. Because of the `class` constraint, requests whose response is a value type, including `Mediator.Unit` commands, cannot use this behavior. Request and response data are logged by type name only, never by value, so no payload ends up in logs.

`StreamLoggingBehavior<TRequest, TResponse>` is the `IStreamPipelineBehavior` equivalent for `IStreamRequest<TResponse>`. It logs once at the start, then per streamed item logs "Handled", and logs a warning when the time to that item exceeded 3 whole seconds. The timer stops after the first item.

### DiagnosticsPipelineBehavior

`DiagnosticsPipelineBehavior<TRequest, TResponse>` adds tracing and metrics for commands and queries. Constraints: `TRequest : IRequest<TResponse>`, `TResponse : notnull`, so it works with `Unit` commands.

Behavior per message:

| Message type | Check | What it does |
| --- | --- | --- |
| Command | `message is ICommandBase` | `CommandHandlerMetrics.StartExecuting`, runs `next` inside `CommandHandlerActivity.Execute`, then `FinishExecuting`. |
| Query | `message is IQueryBase` | The same with `QueryHandlerMetrics` and `QueryHandlerActivity`. |
| Anything else | neither marker | Calls `next` unchanged. |

On an exception it records a failure (`FailedCommand` or `FailedQuery`) and rethrows.

Each activity is named `CommandHandler.<HandlerName>/<CommandName>` or `QueryHandler.<HandlerName>/<QueryName>`, has kind `Consumer`, and carries four tags: the request name, its full type name, the handler name and the handler full type name. The handler is found by scanning the request type's assembly for a type implementing `ICommandHandler<,>` or `IQueryHandler<,>` for that request; when none is found the handler tags are empty.

Metrics are created from `IDiagnosticsProvider.Meter`:

| Instrument | Type | Name suffix | Updated when |
| --- | --- | --- | --- |
| Active count | `UpDownCounter<long>` | `command.handler.active.count` | +1 on start, -1 on success. |
| Total count | `Counter<long>` | `command.handler.total.count` | +1 on start. |
| Success count | `Counter<long>` | `command.handler.success.count` | +1 on success. |
| Failed count | `Counter<long>` | `command.handler.failed.count` | +1 on failure. |
| Duration | `Histogram<double>` (unit `s`) | `command.handler.duration` | Recorded on success. |

The names are prefixed with the instrumentation name, which defaults to `default-instrumentation`. Set it once at startup with `TelemetryTags.Configure("orders-api")` from `Squirrel.Core.Diagnostics`. Tag names follow the same prefix, for example `orders-api.command` and `orders-api.command.handler.type`.

> [!WARNING]
> Three details of the current implementation affect dashboards and alerts:
>
> - `QueryHandlerMetrics` registers its instruments with the command metric names (`TelemetryTags.Metrics.Application.Commands.*`), not the query ones. Command and query measurements therefore land in the same instruments and are told apart only by their tags.
> - On failure, only the failed counter is incremented. The active counter is not decremented, so it drifts upward when handlers throw.
> - Duration is recorded with `Stopwatch.Elapsed.Seconds`, the whole-seconds component, so any handler that runs in less than one second records `0`.

See [Diagnostics](/guide/modules/core/diagnostics) and [Observability](/guide/concepts/observability) for how the meters and activity sources reach OpenTelemetry.

## Testing

Handlers are plain classes, so unit tests call `Handle` directly without Mediator:

```csharp
[Fact]
public async Task Should_ReturnId_When_ProductIsCreated()
{
    await using var db = TestDb.Create();
    var handler = new CreateProductHandler(db);

    var id = await handler.Handle(new CreateProduct("Keyboard", 49.9m), CancellationToken.None);

    id.ShouldNotBe(Guid.Empty);
    db.Products.Count().ShouldBe(1);
}
```

Page types need no infrastructure either:

```csharp
[Fact]
public void Should_ReportNextPage_When_MoreItemsExist()
{
    var page = PageList<string>.Create(["a", "b"], pageNumber: 1, pageSize: 2, totalItems: 5);

    page.TotalPages.ShouldBe(3);
    page.HasNext.ShouldBeTrue();
    page.HasPrevious.ShouldBeFalse();
    page.CurrentStartIndex.ShouldBe(1);
    page.CurrentEndIndex.ShouldBe(2);
}
```

For end-to-end tests that resolve `ICommandBus` and `IQueryBus` from a real container, build the host with `AddMediator` and `AddCoreServices()` as in your application.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `NotImplementedException` when sending | `NullMediator` is registered. Call `AddMediator` before `AddCoreServices()`. |
| No logs or metrics for requests | `LoggingBehavior` or `DiagnosticsPipelineBehavior` is not in the Mediator `PipelineBehaviors` array. |
| `ScheduleAsync` or `SendExternalAsync` returns but nothing happens | Only `NullMessagePersistenceService` is registered. Add a persistence and messaging module. |
| Compile error "ambiguous reference ICommand" | Both `Mediator` and `Squirrel.Abstractions.Commands` are imported. Remove `using Mediator;`. |
| Paged query ignores `Filters` or `SortOrder` | The property is not marked for Sieve (`CanFilter` or `CanSort`) or mapped in a Sieve configuration. |
| Handler not found | The handler lives in an assembly the Mediator source generator did not scan. |

## Usage scenarios

### Minimal service with the buses only

Choose this for a prototype or an internal tool that needs a command and query separation and nothing else.

```csharp
builder.Services.AddMediator(options => options.ServiceLifetime = ServiceLifetime.Scoped);
builder.AddCoreServices();
```

There are no options to set in configuration for the buses themselves, so no environment variables apply. Why this configuration: it avoids behavior overhead and keeps the pipeline empty. You lose logging and metrics, and `ScheduleAsync` and `SendExternalAsync` are no-ops.

### API with logging and metrics

Choose this for a production HTTP service where every command and query should be traced and counted.

```csharp
using Squirrel.Core.Diagnostics;
using Squirrel.Core.Pipelines;

TelemetryTags.Configure("orders-api");

builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors =
    [
        typeof(DiagnosticsPipelineBehavior<,>),
        typeof(LoggingBehavior<,>),
    ];
    options.StreamPipelineBehaviors = [typeof(StreamLoggingBehavior<,>)];
});
builder.AddCoreServices();
```

Why this configuration: diagnostics sits first in the array so the activity and metrics cover the other behaviors as long as the first entry is the outermost one in your Mediator version (verify in the Mediator documentation). Remember that `LoggingBehavior` skips `Unit` commands because of its `class` constraint; the diagnostics behavior still covers them.

### Paged catalogue with limits

Choose this for list endpoints with client-driven filtering and sorting, where you want to cap the page size.

```json
{
  "Sieve": {
    "DefaultPageSize": 20,
    "MaxPageSize": 100,
    "CaseSensitive": false,
    "ThrowExceptions": false
  }
}
```

```bash
Sieve__DefaultPageSize=20
Sieve__MaxPageSize=100
Sieve__CaseSensitive=false
Sieve__ThrowExceptions=false
```

```csharp
using Sieve.Models;

builder.Services.Configure<SieveOptions>(builder.Configuration.GetSection("Sieve"));
builder.AddCoreServices();
```

Why this configuration: `SieveOptions` comes from the Sieve package, and Core only consumes it through `IOptions<SieveOptions>`, so you must bind it. The `PageSize` on `PageQuery` is still supplied by the client, so `MaxPageSize` is what protects the database. Check the Sieve documentation for each option's exact semantics.

### Outbox-backed internal commands

Choose this when a command must trigger follow-up work in the same service (sending an email after an order is placed) and that follow-up must survive a restart.

```csharp
public sealed record SendOrderConfirmation(Guid OrderId) : InternalCommand;

public sealed class PlaceOrderHandler(OrdersDbContext db, ICommandBus commandBus)
    : CommandHandler<PlaceOrder, Guid>
{
    protected override async ValueTask<Guid> HandleCommandAsync(PlaceOrder command, CancellationToken ct)
    {
        var order = Order.Place(command.CustomerId, command.ProductIds);
        db.Orders.Add(order);
        await commandBus.ScheduleAsync(new SendOrderConfirmation(order.Id), ct);
        await db.SaveChangesAsync(ct);
        return order.Id;
    }
}
```

```json
{
  "MessagingOptions": {
    "OutboxEnabled": true
  }
}
```

```bash
MessagingOptions__OutboxEnabled=true
```

Why this configuration: `PlaceOrder` implements `ITxCommand<Guid>`, so a transaction behavior can wrap the handler; the stored internal command commits with the order. `MessagingOptions.OutboxEnabled` comes from the Core options table; the actual storage needs a persistence module that implements `IMessagePersistenceService`. Without one, `ScheduleAsync` silently does nothing.

### Commands that cross service boundaries

Choose this when the receiver of the work is another service, for example an inventory service reserving stock.

```csharp
public sealed class PlaceOrderHandler(OrdersDbContext db, IAsyncCommandBus asyncBus)
    : CommandHandler<PlaceOrder, Guid>
{
    protected override async ValueTask<Guid> HandleCommandAsync(PlaceOrder command, CancellationToken ct)
    {
        var order = Order.Place(command.CustomerId, command.ProductIds);
        db.Orders.Add(order);

        foreach (var productId in command.ProductIds)
        {
            await asyncBus.SendExternalAsync(new ReserveStock(order.Id, productId, 1), ct);
        }

        await db.SaveChangesAsync(ct);
        return order.Id;
    }
}
```

Why this configuration: `IAsyncCommandBus` avoids Mediator entirely and writes a message envelope (correlation id from the current metadata, causation id from `MessageId`) to the outbox. The trade-off is that the sender gets no response; use an integration event back from the inventory service to learn the outcome. See [Events and messaging](/guide/concepts/events-and-messaging).

## Next steps

- [Domain events](/guide/modules/core/events) covers what happens inside a command handler when an aggregate raises events.
- [Messaging](/guide/modules/core/messaging) explains the outbox that `ScheduleAsync` and `SendExternalAsync` depend on.
- [Persistence](/guide/modules/core/persistence) shows transaction behaviors for `ITxCommand` and the repository paging helpers.
- [Query caching](/guide/modules/caching/query-caching) adds caching behaviors to the same Mediator pipeline.
