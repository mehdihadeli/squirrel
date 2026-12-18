---
title: Abstractions
description: Overview of Squirrel.Abstractions, the contract-only package of interfaces and small records shared by every Squirrel module and your service.
---

# Abstractions

`Squirrel.Abstractions` is the contract package of Squirrel. It defines the interfaces and a few small records and enums (commands, queries, events, messages, repositories, caching, scheduling, serialization, web modules) that the runtime modules implement and that your application code depends on. Nothing in it registers services or reads configuration.

## At a glance

- **Package:** `Squirrel.Abstractions` (the default package id, no override in the project file)
- **Root namespace:** `Squirrel.Abstractions`, with sub-namespaces per area (listed below)
- **Install:** `dotnet add package Squirrel.Abstractions`
- **Registration:** none. The package has no `AddXxx` extension method and no options class.
- **Key types:** `ICommand<TResponse>`, `IQuery<TResponse>`, `IDomainEvent`, `IMessage`, `IRepository<TEntity, TId>`, `IUnitOfWork`, `ICacheService`, `IScheduler`, `IModuleConfiguration`
- **Reference page:** [Interface reference](/guide/modules/abstractions/interfaces) lists every public type and member.

## Why a separate contracts package exists

A Squirrel service is built from modules that depend on each other only through interfaces. The command bus, the outbox, the cache and the event store are all replaceable; your handlers and domain code should not care which implementation is wired in. Keeping the contracts in their own package gives three practical benefits:

- A domain or application class library can reference the contracts without referencing the runtime (`Squirrel.CoreKit`) or any infrastructure module.
- Infrastructure modules such as caching, Marten or EventStoreDB implement the same interfaces, so swapping one for another does not change handler code.
- Unit tests can substitute any contract with a fake without starting a host.

> [!NOTE]
> The NuGet package id of the runtime module `Squirrel.Core` is `Squirrel.CoreKit`. `Squirrel.Abstractions` keeps its own name. `Squirrel.Core` references it through a project reference, so installing `Squirrel.CoreKit` brings the contracts in transitively.

## What the package contains

| Namespace | Contents | Implemented in |
| --- | --- | --- |
| `Squirrel.Abstractions` | `FilterModel` record (`FieldName`, `Comparision`, `FieldValue`) | Used directly |
| `Squirrel.Abstractions.Commands` | `ICommand`, `ICommand<TResponse>`, `ICommandHandler<,>`, `ICommandBus`, `IAsyncCommandBus`, `IInternalCommand`, `ITxCommand` | `CommandBus`, `AsyncCommandBus` in Squirrel.Core |
| `Squirrel.Abstractions.Queries` | `IQuery<TResponse>`, `IStreamQuery<T>`, `IQueryHandler<,>`, `IQueryBus`, `IItemQuery<,>`, `IPageQuery<T>` | `QueryBus` in Squirrel.Core |
| `Squirrel.Abstractions.Events` | `IEvent`, `IDomainEvent`, `IDomainNotificationEvent<T>`, handlers, publishers, mappers, `IInternalEventBus` | `InternalEventBus`, `DomainEventPublisher` in Squirrel.Core |
| `Squirrel.Abstractions.Messages` | `IMessage`, `IIntegrationEvent`, envelopes, `MessageEnvelopeMetadata`, `IBusPublisher`, `IExternalEventBus`, `IMessagePersistenceService` | Null implementations in Squirrel.Core; Wolverine integration modules |
| `Squirrel.Abstractions.Domain` | `IEntity`, `IAggregate`, `IBusinessRule`, identity records, audit and version interfaces | `Entity<TId>`, `Aggregate<TId>` in Squirrel.Core |
| `Squirrel.Abstractions.Persistence` | `IRepository<,>`, `IUnitOfWork`, `ITransactionAble`, seeders, `IEventRepository<,>` | `EfRepositoryBase`, `EfUnitOfWork` in Squirrel.Core; Mongo module |
| `Squirrel.Abstractions.Persistence.EfCore` | `IDbContext`, `IEfRepository<,>`, `IEfUnitOfWork<T>`, `IRetryDbContextExecution` | Squirrel.Core and EF Core persistence modules |
| `Squirrel.Abstractions.Persistence.Mongo` | `IMongoDbContext`, `IMongoRepository<,>`, `IMongoUnitOfWork<T>` | `Squirrel.Persistence.Mongo` |
| `Squirrel.Abstractions.Persistence.EventStore` | `IEventStore`, `IAggregateStore`, `AppendResult`, `ExpectedStreamVersion`, projections | In-memory store in Squirrel.Core, Marten, EventStoreDB |
| `Squirrel.Abstractions.Caching` | `ICacheService`, `ICacheRequest<,>`, `IInvalidateCacheRequest<,>`, `IRedisPubSubService`, `CacheSerializationType` | `CacheService`, `RedisPubSubService` in Squirrel.Caching |
| `Squirrel.Abstractions.Scheduler` | `ICommandScheduler`, `IMessageScheduler`, `IScheduler`, `ScheduleSerializedObject` | `NullCommandScheduler` in Squirrel.Core |
| `Squirrel.Abstractions.Serialization` | `ISerializer`, `IMessageSerializer` | Newtonsoft in Squirrel.Core, MemoryPack in `Squirrel.Serialization` |
| `Squirrel.Abstractions.Core` | `IIdGenerator<TId>`, `IPageList<T>`, `IPageRequest`, diagnostics contracts | `GuidIdGenerator`, `ActivityRunner`, `DiagnosticsProvider` in Squirrel.Core |
| `Squirrel.Abstractions.Types` | `ITypeList`, `ITypeList<TBaseType>` | Squirrel.Core |
| `Squirrel.Abstractions.Web` | `IGatewayProcessor<TModule>`, minimal API endpoint contracts, `ICompositionRoot`, `IModuleConfiguration`, `IProblemDetailMapper`, `IRequestStorage` | `GatewayProcessor<TModule>` in Squirrel.Web |

The [interface reference](/guide/modules/abstractions/interfaces) documents each of these with members and constraints.

## How the contracts layer

```mermaid
flowchart TD
    App["Your service (handlers, endpoints, aggregates)"]
    Abs["Squirrel.Abstractions (contracts)"]
    Core["Squirrel.CoreKit (buses, pipelines, domain base types)"]
    Infra["Infrastructure modules (caching, persistence, messaging, serialization)"]
    Web["Squirrel.Web (gateway, minimal API hosting)"]
    App --> Abs
    Core --> Abs
    Infra --> Abs
    Web --> Abs
    App -. "registers at startup" .-> Core
    App -. "registers at startup" .-> Infra
    App -. "registers at startup" .-> Web
```

Your code talks to the contracts. At startup the host registers the runtime modules, and the dependency injection container resolves each contract to a concrete class. See [Architecture](/guide/architecture) for the full module map.

## Dependencies you inherit

The project file shows that the package is not dependency-free. It references:

| Dependency | Why it is there |
| --- | --- |
| `Microsoft.AspNetCore.App` (framework reference) | Minimal API contracts use `HttpContext`, `IEndpointRouteBuilder`, `RouteHandlerBuilder`, `IResult`. |
| `Mediator.Abstractions` | `IRequest<T>`, `INotification`, `IStreamRequest<T>` and their handlers are the base of commands, queries and events. |
| `Microsoft.EntityFrameworkCore` | `IDbContext`, `IDataSeeder<TContext>`, `IEfUnitOfWork<TContext>`, `IDbFacadeResolver`. |
| `Ardalis.Specification` | Repository read methods accept `ISpecification<TEntity>`. |
| `MongoDB.Driver` | `IMongoDbContext` exposes `IMongoCollection<T>`. |
| `OpenTelemetry.Api` | `PropagationContext` in `StreamEventMetadata`, `ActivityContext` in diagnostics contracts. |
| `Microsoft.Extensions.*` abstractions | Configuration, dependency injection, hosting, logging and options. |

> [!IMPORTANT]
> Because of the ASP.NET Core framework reference and the EF Core and MongoDB packages, a class library that references `Squirrel.Abstractions` gets those types in its compilation. The package is "contracts only" in the sense that it contains no behavior, not in the sense that it is lightweight. Define your own contracts assembly if you need a truly dependency-free message definition.

The Mediator source generator (`Mediator.SourceGenerator`) is intentionally not referenced here. A comment in the project file states that it must be referenced by the project that contains the handlers so that generation works.

## Installing and referencing

Reference the package from any project that only needs the contracts:

```bash
dotnet add package Squirrel.Abstractions
```

An executable service normally installs the runtime module instead, which brings the contracts with it:

```bash
dotnet add package Squirrel.CoreKit
```

The modules are versioned together, so keep one version for `Squirrel.Abstractions` and every other Squirrel package. See [Versioning](/guide/versioning).

## Using the contracts

A command, its handler, a query and an integration event, all written against the contracts:

```csharp
using Mediator;
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Core;
using Squirrel.Abstractions.Messages;
using Squirrel.Abstractions.Queries;

namespace Orders.Application;

public sealed record CreateOrder(Guid CustomerId, decimal Total) : ICommand<Guid>;

public sealed record GetOrderTotal(Guid OrderId) : IQuery<decimal>;

public sealed record OrderCreated(Guid OrderId, Guid CustomerId) : IIntegrationEvent
{
    public Guid MessageId { get; } = Guid.CreateVersion7();
    public DateTime Created { get; } = DateTime.UtcNow;
}

public sealed class CreateOrderHandler(IIdGenerator<Guid> ids, IBusPublisher bus)
    : ICommandHandler<CreateOrder, Guid>
{
    public async ValueTask<Guid> Handle(CreateOrder command, CancellationToken cancellationToken)
    {
        var orderId = ids.New();
        await bus.PublishAsync(new OrderCreated(orderId, command.CustomerId), cancellationToken);
        return orderId;
    }
}
```

The handler depends only on contracts, so it compiles in a project that references nothing but `Squirrel.Abstractions`. Squirrel.Core also provides an `IntegrationEvent` base record in `Squirrel.Core.Messages` that supplies `MessageId` and `Created`.

Sending the command from an endpoint or another class uses `ICommandBus`:

```csharp
var orderId = await commandBus.SendAsync(new CreateOrder(customerId, 49.90m), cancellationToken);
```

## Conventions used across the contracts

- Commands and queries are Mediator requests. `ICommand<TResponse>` and `IQuery<TResponse>` both require `TResponse : notnull`; use `ICommand` (which is `ICommand<Unit>`) for commands without a result.
- Events are Mediator notifications. `IEvent` extends `INotification`, so every domain event can be published in process.
- `IMessage` is the base of messages that cross a process boundary. `IIntegrationEvent` and `IAsyncCommand` are both `IMessage`.
- Bus methods take a `CancellationToken` with a default value. Pass the request token through.
- Marker interfaces carry no members and exist for registration scanning or pipeline selection: `ICommandBase`, `IQueryBase`, `ITxRequest`, `IHaveSoftDelete`, `IHaveNotificationEvent`, `IHaveExternalEvent`.
- Identity types are records: `Identity<TId>`, `AggregateId<T>`, `EntityId<T>` and their `long` shortcuts.

## Known quirks

These come straight from the source and are worth knowing before you write code against it:

- The property on `FilterModel` is spelled `Comparision` (not `Comparison`).
- The interface `IMessageSerializer` is declared in a file named `IMessageSerilizer.cs`; the type name itself is spelled correctly.
- `Identity<TId>.ToString()` and `IdAsString()` return the type name of the identity (`GetType().Name`), not the wrapped value. Use `.Value` when you need the value.
- `IMessageMetadataAccessor` exposes `GetCautionId()`. `MessageEnvelopeMetadata` has a separate `CausationId` property.
- `IDomainEvent.AggregateId` is declared as `dynamic`.
- `IPageRepository<TEntity, TKey>` is an empty interface; it declares no members.

## Testing against the contracts

Because every collaborator is an interface, handlers are tested by supplying fakes. Squirrel also ships one test-oriented contract: `IMessagingTestHarness` records consumed and published envelopes and offers `WaitForPublishedMessage<T>()` and `IsConsumedMessage<T>()` so integration tests can assert on messaging without a real broker. The package's own unit test only checks the `FilterModel` record; the interfaces carry no behavior to test.

## Usage scenarios

The package has no options, no configuration section and therefore no environment variables. The scenarios below differ in which parts of the contracts they use and where the implementation comes from.

### Contracts-only class library for a bounded context

Use this when the domain and application layers must not reference hosting or infrastructure. The class library references only `Squirrel.Abstractions` and defines commands, queries and events; the host project references `Squirrel.CoreKit` and the infrastructure modules.

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Squirrel.Abstractions" />
  </ItemGroup>
</Project>
```

Why this configuration: the layering rule is enforced by project references. The version comes from your central package management file (`Directory.Packages.props`) or an explicit `Version` attribute. Remember the dependency list above: the library still compiles against ASP.NET Core, EF Core and MongoDB types.

### Replacing a default with your own implementation

Use this when a contract has a default you do not want, for example the identity strategy. `IIdGenerator<TId>` has one method, so a custom implementation is short.

```csharp
using Squirrel.Abstractions.Core;

namespace Orders.Infrastructure;

public sealed class PrefixedIdGenerator : IIdGenerator<string>
{
    public string New() => $"ord-{Guid.CreateVersion7():N}";
}
```

```csharp
builder.Services.AddSingleton<IIdGenerator<string>, PrefixedIdGenerator>();
```

Why this configuration: the generic argument is part of the service type, so this registration does not replace `IIdGenerator<Guid>` (implemented by `GuidIdGenerator` in Squirrel.Core). When you replace a contract that a module already registers, register your implementation after the module so that the last registration wins in Microsoft dependency injection.

### Unit testing a handler with fakes

Use this to test application logic without a host. The handler from the earlier example needs `IIdGenerator<Guid>` and `IBusPublisher`; both are small to fake.

```csharp
using Squirrel.Abstractions.Core;
using Squirrel.Abstractions.Messages;

namespace Orders.Tests;

public sealed class FixedIdGenerator(Guid id) : IIdGenerator<Guid>
{
    public Guid New() => id;
}

public sealed class RecordingBus : IBusPublisher
{
    public List<object> Published { get; } = [];

    public Task PublishAsync<TMessage>(TMessage message, CancellationToken cancellationToken = default)
        where TMessage : class, IMessage
    {
        Published.Add(message);
        return Task.CompletedTask;
    }

    public Task PublishAsync<TMessage>(
        IMessageEnvelope<TMessage> messageEnvelope,
        CancellationToken cancellationToken = default
    )
        where TMessage : class, IMessage
    {
        Published.Add(messageEnvelope);
        return Task.CompletedTask;
    }

    public Task PublishAsync(IMessageEnvelopeBase messageEnvelope, CancellationToken cancellationToken = default)
    {
        Published.Add(messageEnvelope);
        return Task.CompletedTask;
    }

    public Task PublishAsync<TMessage>(
        TMessage message,
        string? exchangeOrTopic = null,
        string? queue = null,
        CancellationToken cancellationToken = default
    )
        where TMessage : class, IMessage
    {
        Published.Add(message);
        return Task.CompletedTask;
    }

    public Task PublishAsync<TMessage>(
        IMessageEnvelope<TMessage> messageEnvelope,
        string? exchangeOrTopic = null,
        string? queue = null,
        CancellationToken cancellationToken = default
    )
        where TMessage : class, IMessage
    {
        Published.Add(messageEnvelope);
        return Task.CompletedTask;
    }
}
```

Why this configuration: `IBusPublisher` has five methods, so a hand-written fake is verbose. A mocking library removes that cost; either way the test needs no container.

### Multi-module service composed from module configurations

Use this when a modular monolith hosts several bounded contexts in one process. Each module implements `IModuleConfiguration` and the host calls its three methods.

```csharp
using Squirrel.Abstractions.Web.Module;

namespace Orders.Module;

public sealed class OrdersModule : IModuleConfiguration
{
    public WebApplicationBuilder AddModuleServices(WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<IOrderNumbers, OrderNumbers>();
        return builder;
    }

    public Task<WebApplication> ConfigureModule(WebApplication app) => Task.FromResult(app);

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints) => endpoints;
}
```

```csharp
var module = new OrdersModule();
module.AddModuleServices(builder);
var app = builder.Build();
await module.ConfigureModule(app);
module.MapEndpoints(app);
```

Why this configuration: the contract only fixes the three lifecycle methods; ordering and discovery are up to the host. `IGatewayProcessor<TModule>` then lets other code call a module through that module's own scope (see the [interface reference](/guide/modules/abstractions/interfaces)).

## Next steps

- [Interface reference](/guide/modules/abstractions/interfaces) documents every interface, record and member.
- [Core](/guide/modules/core) provides the buses, pipelines and base types that implement these contracts.
- [Web](/guide/modules/web) hosts minimal API endpoints, modules and the gateway.
- [All packages](/guide/packages) lists every module.
