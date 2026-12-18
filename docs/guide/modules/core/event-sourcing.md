---
title: Event sourcing
description: Event-sourced aggregates, stream names, the aggregate store, the in-memory event store and read projections in Squirrel.Core (package Squirrel.CoreKit).
---

# Event sourcing

Squirrel.Core stores an aggregate as an ordered stream of domain events instead of a row of current state, and rebuilds the aggregate by replaying that stream. The implementation lives in the `Squirrel.Core.Domain.EventSourcing`, `Squirrel.Core.Persistence.EventStore` and `Squirrel.Core.Messages` namespaces of the `Squirrel.CoreKit` package; the contracts (`IEventStore`, `IAggregateStore`, `IEventSourcedAggregate<TId>`, projections) live in `Squirrel.Abstractions`.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions`)
- Namespaces: `Squirrel.Core.Domain.EventSourcing`, `Squirrel.Core.Persistence.EventStore`, `Squirrel.Core.Persistence.EventStore.InMemory`, `Squirrel.Core.Persistence.EventStore.Extensions`, `Squirrel.Core.Messages`, `Squirrel.Abstractions.Persistence.EventStore`, `Squirrel.Abstractions.Persistence.EventStore.Projections`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: `services.AddInMemoryEventStore()` or `services.AddEventSourcing<TEventStore>(params Assembly[] scanAssemblies)`
- Options: none. Core exposes no configuration keys for event sourcing, so no environment variables apply.
- Key types: `EventSourcedAggregate<TId>`, `AggregateStore`, `StreamName`, `StreamEventData`, `InMemoryEventStore`, `InMemoryStream`, `ReadProjectionPublisher`, `StreamEventEnvelope<T>`, `StreamEventEnvelopeFactory`

> [!NOTE]
> The project is named `Squirrel.Core`, but its NuGet `PackageId` is `Squirrel.CoreKit`. Use `Squirrel.CoreKit` in `dotnet add package` and `PackageReference`.

## Why event sourcing

A conventional repository overwrites state: after `Order.Confirm()` the database holds `Status = Confirmed` and the earlier values are gone. In an event-sourced aggregate the facts are the source of truth. `OrderPlaced`, `ItemAdded` and `OrderConfirmed` are appended to a stream and never changed; the current state is a fold over that history.

What this buys:

- A complete audit trail without extra tables.
- The ability to build new read models later by replaying history.
- Optimistic concurrency that falls out of the stream version: a write succeeds only if nobody appended since you loaded.

What it costs: every state change needs an event type, loading means replaying events, and querying across aggregates needs separate read models. Use it for aggregates where history matters. Do not use it for plain CRUD data. For the theory see [Event sourcing concepts](/guide/concepts/event-sourcing); for state-based persistence see [Persistence](/guide/modules/core/persistence).

```mermaid
flowchart LR
    A["Command handler"] --> B["IAggregateStore.GetAsync"]
    B --> C["IEventStore.AggregateStreamAsync"]
    C -->|"Fold each event"| D["EventSourcedAggregate"]
    D -->|"ApplyEvent"| E["Uncommitted domain events"]
    E --> F["IAggregateStore.StoreAsync"]
    F -->|"AppendEventsAsync with expected version"| G[("Event stream")]
    F --> H["IAggregatesDomainEventsRequestStorage"]
```

## Building blocks

| Type | Namespace | Role |
| --- | --- | --- |
| `EventSourcedAggregate<TId>` | `Squirrel.Core.Domain.EventSourcing` | Base class for aggregates. Tracks uncommitted events and versions. |
| `IAggregateStore` / `AggregateStore` | `Squirrel.Abstractions...` / `Squirrel.Core.Persistence.EventStore` | Repository-like load and store of aggregates. |
| `IEventStore` | `Squirrel.Abstractions.Persistence.EventStore` | Low-level stream storage contract. |
| `InMemoryEventStore` | `Squirrel.Core.Persistence.EventStore.InMemory` | The only `IEventStore` implementation in Core. |
| `StreamName` | `Squirrel.Core.Persistence.EventStore` | Builds the stream id for an aggregate. |
| `StreamEventData` | `Squirrel.Core.Persistence.EventStore` | Serialized event row used by the in-memory store. |
| `StreamEventEnvelope<T>` | `Squirrel.Core.Messages` | Event plus `StreamEventMetadata`. |
| `ReadProjectionPublisher` | `Squirrel.Core.Persistence.EventStore` | Runs every `IHaveReadProjection` for an event. |

## Writing an event-sourced aggregate

Derive from `EventSourcedAggregate<TId>`. State changes go through the protected `ApplyEvent` method, and each event type needs a matching `Apply` method.

### The base class

`EventSourcedAggregate<TId>` extends `Entity<TId>` and implements `IEventSourcedAggregate<TId>`.

| Member | Purpose |
| --- | --- |
| `OriginalVersion` | Version when the aggregate was loaded. `-1` for a new aggregate. Used as the expected stream version on store. |
| `CurrentVersion` | Version after applying pending events. `-1` for a new aggregate. |
| `ApplyEvent<TDomainEvent>(event, isNew = true)` | Protected. When `isNew` is true, queues the event as uncommitted; then calls `When` and increments `CurrentVersion`. |
| `When(object event)` | Invokes the matching `Apply` method. Versions are untouched. |
| `Fold(object event)` | Calls `When`, then increments both `OriginalVersion` and `CurrentVersion`. Used when replaying history. |
| `LoadFromHistory(IEnumerable<IDomainEvent>)` | Calls `Fold` for each event. |
| `AddDomainEvents(IDomainEvent)` | Queues an event; ignores one whose `EventId` is already queued; calls `WithAggregate(Id, CurrentVersion + 1)`. |
| `HasUncommittedDomainEvents()` / `GetUncommittedDomainEvents()` | Inspect pending events (the getter returns a copy). |
| `DequeueUncommittedDomainEvents()` | Returns pending events, clears the queue and sets `OriginalVersion = CurrentVersion`. |
| `ClearDomainEvents()` | Clears pending events without touching versions. |
| `CheckRule(IBusinessRule)` and `CheckRule<T>(IBusinessRuleWithExceptionType<T>)` | Throw when a rule is broken. See [Domain modeling](/guide/modules/core/domain-modeling). |

### Apply method rules

`When` looks up an instance method named `Apply` with one parameter whose type matches the event type, using reflection over public and non-public instance methods. `internal` or `private` `Apply` methods work. If no method matches, `When` throws `AggregateException` with the message `Can't find 'Apply' method for domain event: '<EventName>'`.

Keep `Apply` free of validation and side effects: it runs again every time the aggregate is loaded. Put checks in the command methods before calling `ApplyEvent`.

### Example aggregate

```csharp
using Squirrel.Core.Domain.EventSourcing;
using Squirrel.Core.Events.Internal;

namespace Orders.Domain;

public record OrderPlaced(Guid OrderId, Guid CustomerId) : DomainEvent;

public record OrderItemAdded(Guid OrderId, Guid ProductId, int Quantity) : DomainEvent;

public record OrderConfirmed(Guid OrderId, DateTime ConfirmedAt) : DomainEvent;

public enum OrderStatus
{
    Pending = 1,
    Confirmed = 2,
}

public class Order : EventSourcedAggregate<Guid>
{
    private readonly List<(Guid ProductId, int Quantity)> _items = [];

    public Guid CustomerId { get; private set; }
    public OrderStatus Status { get; private set; }
    public IReadOnlyList<(Guid ProductId, int Quantity)> Items => _items;

    public static Order Place(Guid customerId)
    {
        var order = new Order { Id = Guid.NewGuid() };
        order.ApplyEvent(new OrderPlaced(order.Id, customerId));
        return order;
    }

    public void AddItem(Guid productId, int quantity)
    {
        if (Status != OrderStatus.Pending)
        {
            throw new InvalidOperationException("Only pending orders can be changed.");
        }

        ApplyEvent(new OrderItemAdded(Id, productId, quantity));
    }

    public void Confirm() => ApplyEvent(new OrderConfirmed(Id, DateTime.UtcNow));

    internal void Apply(OrderPlaced @event)
    {
        CustomerId = @event.CustomerId;
        Status = OrderStatus.Pending;
    }

    internal void Apply(OrderItemAdded @event) => _items.Add((@event.ProductId, @event.Quantity));

    internal void Apply(OrderConfirmed @event) => Status = OrderStatus.Confirmed;
}
```

`DomainEvent` is in `Squirrel.Core.Events.Internal`; see [Events](/guide/modules/core/events).

> [!IMPORTANT]
> `Entity<TId>.Id` is declared `{ get; init; }`, so an `Apply` method cannot assign it. The aggregate store creates the instance through a parameterless constructor and then folds events, which means a rehydrated aggregate has `Id` equal to `default(TId)` unless the type provides its own way to set it. Core does not show a built-in solution for this; the tests set `Id` in an object initializer only when creating new aggregates. Verify `Id` on loaded aggregates in your own tests before relying on it in `StoreAsync`, which derives the stream name from `aggregate.Id`.

> [!NOTE]
> The aggregate needs a public parameterless constructor. `AggregateFactory<T>.CreateAggregate()` compiles `new T()` and throws `Aggregate <Name> does not have a parameterless constructor` if the type has none.

## Versions and optimistic concurrency

Versions are zero-based event counts. A new aggregate has `OriginalVersion = -1` and `CurrentVersion = -1`. After the first `ApplyEvent`, `CurrentVersion` is `0`. A stream with N events has version N - 1.

```mermaid
stateDiagram-v2
    [*] --> New: "Original -1, Current -1"
    New --> Dirty: "ApplyEvent (Current + 1)"
    Dirty --> Dirty: "ApplyEvent (Current + 1)"
    Dirty --> Stored: "StoreAsync then Dequeue (Original = Current)"
    Stored --> Dirty: "ApplyEvent"
    [*] --> Loaded: "GetAsync folds N events (Original = Current = N - 1)"
    Loaded --> Dirty: "ApplyEvent"
```

`ExpectedStreamVersion` (in `Squirrel.Abstractions.Persistence.EventStore`) is a record with a `long Value` and two constants:

| Value | Constant | Meaning |
| --- | --- | --- |
| `-1` | `ExpectedStreamVersion.NoStream` | The stream must not exist or must be empty. |
| `-2` | `ExpectedStreamVersion.Any` | Skip the version check. |
| any other | `new ExpectedStreamVersion(n)` | The stream version must equal `n`. |

`AggregateStore.StoreAsync` uses `aggregate.OriginalVersion` as the expected version unless you pass one explicitly. If another writer appended in between, the append fails with a version mismatch and the caller decides whether to reload and retry.

## StreamName

`Squirrel.Core.Persistence.EventStore.StreamName` builds the stream id and converts implicitly to `string`.

| Member | Result |
| --- | --- |
| `For<T>(string id)` | `"<typeof(T).Name>-<id>"`. Throws if `id` is null or white space. |
| `For<TAggregate, TId>(TId aggregateId)` | Same, using `aggregateId.ToString()`. `TAggregate` must implement `IEventSourcedAggregate<TId>`. |
| `Value` / `ToString()` | The stream id string. |

```csharp
var name = StreamName.For<Order, Guid>(orderId);
// "Order-3f2b6c1e-..."
```

The prefix is the simple type name, not the full name. Two aggregates with the same class name in different namespaces share a stream namespace, so avoid duplicate aggregate names inside one event store.

## AggregateStore

`Squirrel.Core.Persistence.EventStore.AggregateStore` implements `IAggregateStore` over an `IEventStore` and an `IAggregatesDomainEventsRequestStorage`. All methods take `TAggregate : class, IEventSourcedAggregate<TId>, new()`.

| Method | Behavior |
| --- | --- |
| `GetAsync<TAggregate, TId>(id, ct)` | Builds the stream name, creates an empty aggregate, and calls `IEventStore.AggregateStreamAsync` from `StreamReadPosition.Start`, folding each event with `aggregate.Fold`. |
| `StoreAsync<TAggregate, TId>(aggregate, expectedVersion, ct)` | Appends the pending events with `expectedVersion ?? OriginalVersion`, then moves the events into the request storage and calls `CommitAsync`. Returns `AppendResult`. |
| `StoreAsync<TAggregate, TId>(aggregate, ct)` | Same, with `ExpectedStreamVersion(aggregate.OriginalVersion)`. |
| `Exists<TAggregate, TId>(id, ct)` | Calls `IEventStore.StreamExists` for the stream name. |

`StoreAsync` steps:

1. Read `aggregate.GetUncommittedDomainEvents()`.
2. Rewrite each event with `WithAggregate(aggregate.Id, aggregate.CurrentVersion + index + 1)`.
3. Wrap each event with `StreamEventEnvelopeFactory.From(event, new StreamEventMetadata(event.EventId.ToString(), (ulong)event.AggregateSequenceNumber, null))`.
4. Call `IEventStore.AppendEventsAsync(streamName, envelopes, expectedVersion, ct)`.
5. Call `IAggregatesDomainEventsRequestStorage.AddEventsFromAggregate(aggregate)`, which dequeues the pending events and sets `OriginalVersion = CurrentVersion`.
6. Call `IEventStore.CommitAsync`.

Step 5 is how aggregate events reach in-process handlers and the outbox: the per-request storage is read later by the unit of work or interceptor. See [Events](/guide/modules/core/events).

`AppendResult` is a record `(long GlobalPosition, long NextExpectedVersion)`. `AppendResult.None` is `(0, -1)`.

> [!WARNING]
> `AggregateStore` is registered as a singleton, while `IAggregatesDomainEventsRequestStorage` is registered as scoped by `AddCoreServices()`. A singleton that consumes a scoped service is a captive dependency; with scope validation enabled (the default in the Development environment) resolving `IAggregateStore` from the root provider fails. Check this against your host settings before relying on the in-memory setup, and confirm how your chosen event-store package wires it.

## IEventStore

`Squirrel.Abstractions.Persistence.EventStore.IEventStore` is the storage abstraction. Provider packages implement it; Core ships `InMemoryEventStore`, and the `Squirrel.Persistence.Marten` and `Squirrel.Persistence.EventStoreDB` packages ship `MartenEventStore` and `EventStoreDbEventStore`.

| Method | Purpose |
| --- | --- |
| `StreamExists(streamId, ct)` | Whether the stream exists. |
| `GetStreamEventsAsync(streamId, fromVersion?, maxCount, ct)` | Reads event envelopes, optionally from a `StreamReadPosition` and limited in count. |
| `AppendEventAsync(streamId, event, [expectedRevision], ct)` | Appends one envelope. Without an expected revision, uses `NoStream`. |
| `AppendEventsAsync(streamId, events, expectedRevision, ct)` | Appends several envelopes atomically with a version check. |
| `AggregateStreamAsync<TAggregate, TId>(streamId, [fromVersion], defaultState, fold, ct)` | Reads the stream and calls `fold(event)` for each. |
| `CommitAsync(ct)` | Commits pending work. A no-op for the in-memory store. |

## StreamEventEnvelope

`Squirrel.Core.Messages.StreamEventEnvelope<T>` is a record `(T Data, StreamEventMetadata? Metadata)` with `T : class, IDomainEvent`. It implements `IStreamEventEnvelope<T>`, which extends `IStreamEventEnvelopeBase` (`object Data`, `StreamEventMetadata? Metadata`).

`Squirrel.Abstractions.Messages.StreamEventMetadata` is a record:

| Member | Type | Purpose |
| --- | --- | --- |
| `EventId` | `string` | Event id as text. |
| `StreamPosition` | `ulong` | Position in the stream. |
| `LogPosition` | `ulong?` | Position in the global log. `null` when `AggregateStore` creates it. |
| `PropagationContext` | `PropagationContext?` | OpenTelemetry context. Default `null`. |

`StreamEventEnvelopeFactory` creates envelopes:

| Method | Notes |
| --- | --- |
| `From<T>(T data, StreamEventMetadata? metadata)` | Strongly typed. |
| `From(object data, StreamEventMetadata? metadata)` | Resolves `T` from `data.GetType()` with reflection. |
| `From<T>(T data, string eventId, ulong streamPosition, ulong logPosition)` | Builds the metadata for you. |
| `From(object data, string eventId, ulong streamPosition, ulong logPosition)` | Non-generic form of the previous overload. |

Both non-generic overloads use reflection, so the object must be an `IDomainEvent` at runtime or the call fails.

## InMemoryEventStore

`Squirrel.Core.Persistence.EventStore.InMemory.InMemoryEventStore` keeps streams in a `Dictionary<string, InMemoryStream>` plus a global `List<StreamEventData>`. It is for tests, local development and prototypes: nothing is persisted and it takes no locks.

### Serialization

Events are serialized with `Newtonsoft.Json` through `InMemoryStreamEventDataSerializationExtensions`:

| Method | Behavior |
| --- | --- |
| `ToJsonStreamEventData(this IStreamEventEnvelopeBase)` / `ToJsonStreamEventData(this object, metadata?)` | New `StreamEventData` with a fresh `EventId`, `EventType = TypeMapper.AddFullTypeName(type)`, UTF-8 JSON `Data` and `Metadata`, `ContentType = "application/json"`. |
| `DeserializeData(this StreamEventData)` / `DeserializeData<T>` | Resolves the CLR type from `EventType` with `TypeMapper.GetType`, then deserializes. |
| `DeserializeMetadata(this StreamEventData)` | Returns `StreamEventMetadata?`; `null` when no metadata bytes exist. |
| `ToStreamEvent(this StreamEventData)` | Rebuilds an `IStreamEventEnvelopeBase`. |

`TypeMapper.GetType` first checks names registered with `AddShortTypeName` or `AddFullTypeName`, then searches the loaded assemblies by name, and throws `Type map for '<name>' wasn't found!` when neither works. Because the stored type name is the full CLR name, renaming or moving an event class breaks replay of old events; register a stable name with `TypeMapper.AddShortTypeName(type, name)` if you expect that.

### StreamEventData

`StreamEventData` is the stored row:

| Property | Type | Meaning |
| --- | --- | --- |
| `EventId` | `Guid` | Unique event id, generated on serialization. |
| `StreamId` | `string` | Stream the event belongs to. |
| `Name` | `string` | Set by the stream to `"<version>@<streamName>"`. |
| `Data` | `byte[]` | JSON payload. |
| `Metadata` | `byte[]?` | JSON `StreamEventMetadata`. |
| `EventType` | `string` | Full CLR type name. |
| `ContentType` | `string` | `application/json`. |
| `Timestamp` | `DateTimeOffset` | Set on append (`DateTime.Now`). |
| `GlobalEventPosition` | `int` | Position in the global log. |
| `EventNumber` | `int` | Position in the stream. |

### Behavior and limits

- `AppendEventsAsync` appends to an existing stream or creates it, then checks the expected version. With `NoStream` it passes only when the stream is empty; with `Any` it always passes; any other value must equal the stream's current version. A mismatch throws `System.Exception` with `Wrong stream version. Expected X, actual Y` (not a specific concurrency exception type).
- The stream entry is created before the version check, so a failed first append leaves an empty stream and `StreamExists` returns true.
- Reading a missing stream throws `System.Exception` with `Stream with name: <id> not found.`; `AggregateStore.GetAsync` therefore does not return null for an unknown id with this store. Check `Exists` first.
- `AppendResult` carries `GlobalPosition = global count - 1` and `NextExpectedVersion = stream version`.
- `GlobalEventPosition` is assigned once per append batch as the previous last position plus one, so events in one batch share the value. `GetEvents` filters with `GlobalEventPosition < from.Value`, so reading `fromVersion` behaves like a global position filter, not a per-stream one.
- `InMemoryStream` also exposes `GetEventsBackwards(count)`; `IEventStore` does not.
- The store is registered as a singleton and uses unsynchronized collections. Do not use it for concurrent writers.

## Read projections

A read projection updates a read model from an event.

- `IHaveReadProjection` (`Squirrel.Abstractions.Persistence.EventStore.Projections`) has one method: `ProjectAsync<T>(IStreamEventEnvelope<T>, CancellationToken)` with `T : class, IDomainEvent`.
- `IReadProjectionPublisher` has `PublishAsync(IStreamEventEnvelopeBase, ct)` and `PublishAsync<T>(IStreamEventEnvelope<T>, ct)`.
- `ReadProjectionPublisher` creates a service scope, resolves every `IHaveReadProjection` and awaits `ProjectAsync` on each, in registration order. The non-generic overload finds the generic method with reflection using `streamEvent.Data.GetType()`.
- `AddEventSourcing<TEventStore>` scans assemblies for classes assignable to `IHaveReadProjection` and registers them with a transient lifetime; the publisher is registered with `TryAddSingleton`.

`IHaveAggregateStateProjection` (`When` and `Fold`) is the contract that `EventSourcedAggregate<TId>` satisfies through `IHaveEventSourcingAggregate`.

```csharp
using Squirrel.Abstractions.Events;
using Squirrel.Abstractions.Messages;
using Squirrel.Abstractions.Persistence.EventStore.Projections;

namespace Orders.Projections;

public class OrderSummaryProjection(IOrderSummaryStore store) : IHaveReadProjection
{
    public async Task ProjectAsync<T>(IStreamEventEnvelope<T> iStreamEvent, CancellationToken cancellationToken = default)
        where T : class, IDomainEvent
    {
        switch (iStreamEvent.Data)
        {
            case OrderPlaced placed:
                await store.CreateAsync(placed.OrderId, placed.CustomerId, cancellationToken);
                break;
            case OrderConfirmed confirmed:
                await store.MarkConfirmedAsync(confirmed.OrderId, confirmed.ConfirmedAt, cancellationToken);
                break;
        }
    }
}
```

> [!IMPORTANT]
> Nothing in `Squirrel.Core` calls `IReadProjectionPublisher`. `AggregateStore` and `InMemoryEventStore` do not publish events to it, and no hosted service in Core does either. You must call `PublishAsync` yourself, for example from an event handler or a subscription in a provider package, or the projections never run.

## Registration

Two methods in `Squirrel.Core.Persistence.EventStore.Extensions.DependencyInjectionExtensions` extend `IServiceCollection`:

| Method | Registers |
| --- | --- |
| `AddInMemoryEventStore()` | Calls `AddEventSourcing<InMemoryEventStore>()`. |
| `AddEventSourcing<TEventStore>(params Assembly[] scanAssemblies)` | `IAggregateStore` as `AggregateStore` (singleton), `TEventStore` (singleton), `IEventStore` forwarding to `TEventStore` (singleton), the projection publisher and every scanned `IHaveReadProjection` (transient). |

When `scanAssemblies` is empty, Core scans assemblies that reference `Squirrel.Core`. Pass assemblies explicitly if your projections live somewhere else. `AddCoreServices()` does not call either method, so event sourcing is opt-in. The Marten and EventStoreDB packages call `AddEventSourcing` with their own store; see [Marten](/guide/modules/persistence-marten) and [EventStoreDB](/guide/modules/persistence-eventstoredb).

Minimal registration:

```csharp
using Squirrel.Core.Persistence.EventStore.Extensions;

builder.AddCoreServices();
builder.Services.AddInMemoryEventStore();
```

Using the aggregate store from an application service:

```csharp
using Squirrel.Abstractions.Persistence.EventStore;

namespace Orders.Application;

public class OrderService(IAggregateStore aggregateStore)
{
    public async Task<Guid> PlaceAsync(Guid customerId, Guid productId, CancellationToken ct)
    {
        var order = Order.Place(customerId);
        order.AddItem(productId, 2);

        await aggregateStore.StoreAsync<Order, Guid>(order, ct);

        return order.Id;
    }

    public async Task ConfirmAsync(Guid orderId, CancellationToken ct)
    {
        if (!await aggregateStore.Exists<Order, Guid>(orderId, ct))
        {
            throw new KeyNotFoundException($"Order {orderId} not found.");
        }

        var order = await aggregateStore.GetAsync<Order, Guid>(orderId, ct);

        order!.Confirm();

        await aggregateStore.StoreAsync<Order, Guid>(order, ct);
    }
}
```

## Testing

- Test aggregates without a store: call command methods, then assert on state and `GetUncommittedDomainEvents()`. Use `Fold` or `LoadFromHistory` to simulate a loaded aggregate and check `OriginalVersion` and `CurrentVersion`.
- Test the store round trip with `InMemoryEventStore`: store, reload, and compare state. Create a new `InMemoryEventStore` per test because it holds all state.
- Core's own tests (`EventSourcedAggregateTests`, `StreamNameTests`, `AggregateFactoryTests`) cover `When`, `Fold`, `ApplyEvent`, dequeueing and stream names. They do not cover `AggregateStore` or `InMemoryEventStore`.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `Can't find 'Apply' method for domain event` | No one-parameter `Apply` method for that event type on the aggregate. |
| `does not have a parameterless constructor` | The aggregate needs `new()`. |
| `Wrong stream version. Expected X, actual Y` | Concurrent write, or storing a loaded aggregate as new. Reload and retry. |
| `Stream with name: ... not found.` | Reading an unknown stream with the in-memory store. Use `Exists`. |
| `Type map for '...' wasn't found!` | The event class was renamed or moved, or its assembly is not loaded. |
| Read models never update | Nothing calls `IReadProjectionPublisher`. |

## Usage scenarios

Event sourcing has no options in Core, so scenarios differ in registration and the way the aggregate store is used.

### Local development with an in-memory store

Use this for prototypes and unit-style integration tests. Nothing is persisted, so every restart starts empty.

```csharp
using Squirrel.Core.Persistence.EventStore.Extensions;

builder.AddCoreServices();
builder.Services.AddInMemoryEventStore();
```

There are no configuration keys, so there are no environment variables for this scenario.

Why this configuration: it has no infrastructure, and the same `IAggregateStore` code later runs against a real store. The trade-off is no durability and no concurrency safety.

### Explicit projection assemblies

Use this when read projections live in a separate assembly that does not reference `Squirrel.Core` directly.

```csharp
using Orders.Projections;
using Squirrel.Core.Persistence.EventStore.Extensions;

builder.Services.AddEventSourcing<InMemoryEventStore>(typeof(OrderSummaryProjection).Assembly);
```

Why this configuration: the default scan covers only assemblies that reference `Squirrel.Core`; passing assemblies makes discovery explicit. The trade-off is that you must keep the list current.

### Production with a provider store

Use a provider package instead of the in-memory store. Marten and EventStoreDB register `AddEventSourcing` with their own `IEventStore`; follow the connection settings on their pages.

```csharp
using Squirrel.Persistence.Marten.Extensions;

// AddMartenDb calls AddEventSourcing<MartenEventStore> internally.
builder.Services.AddMartenDb(builder.Configuration);
```

See [Marten](/guide/modules/persistence-marten) for the `MartenOptions` configuration keys and their `__` environment variables.

Why this configuration: durable streams and provider-level concurrency. The trade-off is that provider exceptions and positions differ from the in-memory store.

### Optimistic concurrency with an explicit expected version

Use this when a client sends the version it last read, for example through an `If-Match` header.

```csharp
public async Task ConfirmAsync(Guid orderId, long expectedVersion, CancellationToken ct)
{
    var order = await aggregateStore.GetAsync<Order, Guid>(orderId, ct);
    order!.Confirm();

    await aggregateStore.StoreAsync<Order, Guid>(order, new ExpectedStreamVersion(expectedVersion), ct);
}
```

Why this configuration: the append succeeds only if the stream version equals the client's value, even if another request loaded the aggregate after the client did. Pass `ExpectedStreamVersion.Any` to skip the check when last-writer-wins is acceptable.

### Replaying history into a read model

Use this when you add a new projection and need to fill it from existing streams.

```csharp
public async Task RebuildAsync(string streamId, IEventStore eventStore, IReadProjectionPublisher publisher, CancellationToken ct)
{
    var events = await eventStore.GetStreamEventsAsync(streamId, StreamReadPosition.Start, ct);

    foreach (var envelope in events)
    {
        await publisher.PublishAsync(envelope, ct);
    }
}
```

Why this configuration: it reuses the same `IHaveReadProjection` classes for live updates and rebuilds. Projections must be idempotent, because a replay can repeat events.

## Next steps

- [Events](/guide/modules/core/events): how stored domain events reach handlers and the outbox.
- [Domain modeling](/guide/modules/core/domain-modeling): entities, value objects and business rules used by aggregates.
- [Event sourcing concepts](/guide/concepts/event-sourcing): background on streams, folding and projections.
- [Marten](/guide/modules/persistence-marten) and [EventStoreDB](/guide/modules/persistence-eventstoredb): durable event stores.
