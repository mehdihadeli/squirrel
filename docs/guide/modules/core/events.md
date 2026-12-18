---
title: Events
description: Domain events, domain notification events, integration event wrappers, publishers and the internal event bus in Squirrel.Core (package Squirrel.CoreKit).
---

# Events

The `Squirrel.Core.Events` namespace turns facts recorded inside an aggregate into in-process handler calls and outbox messages. It provides the event base records, the publishers that fan an event out, the per-request storage that collects aggregate events, and the `InternalEventBus`. The contracts live in `Squirrel.Abstractions.Events`.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions`)
- Namespaces: `Squirrel.Core.Events`, `Squirrel.Core.Events.Internal`, `Squirrel.Core.Events.Extensions`, `Squirrel.Abstractions.Events`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: `builder.AddCoreServices()` registers everything described here. There is no separate public registration method for events and there are no options or configuration keys, so no environment variables apply.
- Key types: `Event`, `DomainEvent`, `DomainNotificationEvent<TDomainEvent>`, `DomainNotificationEventWrapper<TDomainEventType>`, `IntegrationEventWrapper<TDomainEventType>`, `DomainEventPublisher`, `DomainNotificationEventPublisher`, `InternalEventBus`, `AggregatesDomainEventsStorage`, `DomainEventAccessor`, `IEventMapper`

> [!NOTE]
> The [Core](/guide/modules/core) page calls the package `Squirrel.Core`. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id used in this page.

## Why three kinds of events

An aggregate records what happened as a domain event. Different consumers need that fact in different ways:

| Kind | Interface | Audience | Delivery |
| --- | --- | --- | --- |
| Domain event | `IDomainEvent` | Handlers in the same service, inside the same unit of work | In-process, through Mediator, before commit |
| Domain notification event | `IDomainNotificationEvent<TDomainEvent>` | Handlers outside the aggregate's consistency boundary, still in the same service | Stored through `IMessagePersistenceService.AddNotificationAsync` and processed after commit |
| Integration event | `IIntegrationEvent` | Other services | Wrapped in an envelope and stored through `IMessagePersistenceService.AddPublishMessageAsync` for the outbox |

Domain events can see and change the same transaction as the aggregate. Notification and integration events are written to the message store in that same transaction, so they are only delivered if the business change commits. The background on this split is in [Events and messaging](/guide/concepts/events-and-messaging).

## Event base types

### Event

`Squirrel.Core.Events.Event` is the abstract record behind every event. It implements `IEvent`, which extends Mediator's `INotification`, so any event can be published to Mediator notification handlers.

| Member | Type | Default | Purpose |
| --- | --- | --- | --- |
| `EventId` | `Guid` | `Guid.NewGuid()` | Unique id of this event instance. |
| `EventVersion` | `long` | `-1` | Version of the event or aggregate root. Not set by the publisher. |
| `OccurredOn` | `DateTime` | `DateTime.Now` | Local time the event object was created. |
| `TimeStamp` | `DateTimeOffset` | `DateTimeOffset.Now` | Same moment with an offset. |
| `EventType` | `string` | computed | Full type name from `TypeMapper.AddFullTypeName(GetType())`. |

### DomainEvent

`Squirrel.Core.Events.Internal.DomainEvent` extends `Event` and implements `IDomainEvent`. It adds the aggregate link:

| Member | Type | Purpose |
| --- | --- | --- |
| `AggregateId` | `dynamic` | Id of the aggregate that raised the event. Starts as `null`. |
| `AggregateSequenceNumber` | `long` | Position of the event among the aggregate's pending events. |
| `WithAggregate(dynamic aggregateId, long version)` | `IDomainEvent` | Sets both values and returns the event. |

You normally never call `WithAggregate` yourself. `Aggregate<TId>.AddDomainEvents` calls it with the aggregate id and the current number of pending events. It also ignores an event whose `EventId` is already queued.

```csharp
using Squirrel.Core.Events.Internal;

namespace Orders.Domain.Events;

public record OrderCreated(Guid OrderId, Guid CustomerId, decimal Total) : DomainEvent;
```

### DomainNotificationEvent

`DomainNotificationEvent<TDomainEvent>` is an abstract record that extends `Event`, implements `IDomainNotificationEvent<TDomainEvent>` and carries the originating domain event in its `DomainEvent` property. `TDomainEvent` must implement `IDomainEvent`.

```csharp
using Squirrel.Core.Events.Internal;

namespace Orders.Application.Notifications;

public record OrderCreatedNotification(OrderCreated DomainEvent)
    : DomainNotificationEvent<OrderCreated>(DomainEvent);
```

### Wrappers

Two generic records wrap a domain event without a hand-written class:

| Type | Base | Role |
| --- | --- | --- |
| `DomainNotificationEventWrapper<TDomainEventType>` | `DomainNotificationEvent<TDomainEventType>` | Notification event built from a domain event that carries the `IHaveNotificationEvent` marker. |
| `IntegrationEventWrapper<TDomainEventType>` | `IntegrationEvent` (`Squirrel.Core.Messages`) | Integration event built from a domain event that carries the `IHaveExternalEvent` marker. It exposes the domain event as `DomainEvent`. |

The extension methods `GetWrappedDomainNotificationEvent()` and `GetWrappedIntegrationEvent()` in `Squirrel.Core.Events.Extensions.EventsExtensions` create the wrappers through reflection. Each returns `null` when the domain event does not implement the marker interface. `IHaveNotificationEvent` is in `Squirrel.Abstractions.Events`; `IHaveExternalEvent` is in `Squirrel.Abstractions.Messages`.

> [!WARNING]
> `DomainNotificationEventWrapper<TDomainEventType>` is declared `abstract`, and `GetWrappedDomainNotificationEvent()` instantiates it with `Activator.CreateInstance`. Creating an abstract type throws at runtime, so the `IHaveNotificationEvent` marker path is unlikely to work as written. Use an `IEventMapper` or `IDomainNotificationEventMapper` (see below) for notification events. No test in the repository exercises this path.

## How a domain event is published

`Squirrel.Core.Events.DomainEventPublisher` implements `IDomainEventPublisher`. Its `PublishAsync<T>` has an overload for one event and one for an `IEnumerable<T>`, where `T : class, IDomainEvent`. The enumerable overload publishes events one by one, in order. For each event the publisher does the following:

1. Throws if the event is `null`.
2. Publishes the event to `IInternalEventBus`, which calls the Mediator notification handlers.
3. If the event implements `IHaveNotificationEvent`, creates the wrapper notification and passes it to `IDomainNotificationEventPublisher`.
4. If the event implements `IHaveExternalEvent`, creates the `IntegrationEventWrapper<T>`, builds a message envelope with `MessageEnvelopeFactory.From` using the correlation id from `IMessageMetadataAccessor` and calls `IMessagePersistenceService.AddPublishMessageAsync`.
5. Resolves all registered `IEventMapper` services, asks them (or the single-purpose mappers, see below) for integration events, and stores each as an envelope with `AddPublishMessageAsync`.
6. Asks the mappers for domain notification events and stores each with `IMessagePersistenceService.AddNotificationAsync`.

```mermaid
sequenceDiagram
    participant UoW as Unit of work
    participant Acc as IDomainEventsAccessor
    participant Pub as DomainEventPublisher
    participant Bus as InternalEventBus
    participant Med as Mediator handlers
    participant Map as Event mappers
    participant Store as IMessagePersistenceService
    UoW->>Acc: DequeueUncommittedDomainEvents()
    Acc-->>UoW: domain events
    UoW->>Pub: PublishAsync(events)
    loop each domain event
        Pub->>Bus: Publish(domainEvent)
        Bus->>Med: Publish notification
        Pub->>Map: MapToIntegrationEvent / MapToDomainNotificationEvent
        Map-->>Pub: events or null
        Pub->>Store: AddPublishMessageAsync / AddNotificationAsync
    end
    UoW->>UoW: commit transaction
```

Handlers for the domain event itself run first and synchronously, inside the transaction. Messages added to the store become visible to the outbox processing only when that transaction commits.

### Event mappers

A mapper converts a domain event into an event of another kind and returns `null` when it has nothing to produce for that domain event.

| Interface | Method | Produces |
| --- | --- | --- |
| `IIntegrationEventMapper` | `IIntegrationEvent? MapToIntegrationEvent(IDomainEvent domainEvent)` | Integration event for the outbox. |
| `IDomainNotificationEventMapper` | `IDomainNotificationEvent<IDomainEvent>? MapToDomainNotificationEvent(IDomainEvent domainEvent)` | Domain notification event. |
| `IEventMapper` | both methods above | Combined mapper. |

`DomainEventPublisher` selects mappers with this rule, applied separately for integration and notification events: if at least one `IEventMapper` is registered, only `IEventMapper` services are called; otherwise the single-purpose mappers are called. Mixing a combined mapper and a single-purpose mapper in one service therefore silently ignores the single-purpose one.

```csharp
using Squirrel.Abstractions.Events;
using Squirrel.Abstractions.Messages;
using Squirrel.Core.Messages;
using Orders.Domain.Events;

namespace Orders.Application.Events;

public record OrderCreatedIntegrationEvent(Guid OrderId, Guid CustomerId, decimal Total) : IntegrationEvent;

public class OrderEventMapper : IEventMapper
{
    public IIntegrationEvent? MapToIntegrationEvent(IDomainEvent domainEvent) =>
        domainEvent is OrderCreated e
            ? new OrderCreatedIntegrationEvent(e.OrderId, e.CustomerId, e.Total)
            : null;

    public IDomainNotificationEvent<IDomainEvent>? MapToDomainNotificationEvent(IDomainEvent domainEvent) =>
        domainEvent is OrderCreated e ? new OrderCreatedNotification(e) : null;
}
```

Mappers are discovered by assembly scanning and registered as scoped services (see [Registration](#registration)). You do not register them yourself.

### Publishing notification events directly

`Squirrel.Core.Events.DomainNotificationEventPublisher` implements `IDomainNotificationEventPublisher`. Both `PublishAsync<T>` overloads (single event or `IEnumerable<IDomainNotificationEvent<T>>`) write to `IMessagePersistenceService.AddNotificationAsync`. It does not call any handler itself and the single-event overload throws on `null`.

## Handling events

Handler interfaces in `Squirrel.Abstractions.Events` extend Mediator's `INotificationHandler<TEvent>` through `IEventHandler<TEvent>`:

| Interface | Handles |
| --- | --- |
| `IDomainEventHandler<TEvent>` | A domain event, `TEvent : IDomainEvent`. |
| `IDomainNotificationEventHandler<TNotificationEvent, TDomainEvent>` | A domain notification event for a specific domain event type. |

```csharp
using Squirrel.Abstractions.Events;
using Orders.Domain.Events;

namespace Orders.Application.Handlers;

public class ReserveStockOnOrderCreated(IStockReservations reservations)
    : IDomainEventHandler<OrderCreated>
{
    public async ValueTask Handle(OrderCreated notification, CancellationToken cancellationToken)
    {
        await reservations.ReserveAsync(notification.OrderId, cancellationToken);
    }
}
```

`EventsExtensions` also exposes four helpers that scan an `Assembly[]` and return the message types that have a handler: `GetHandledDomainEventTypes()`, `GetHandledDomainNotificationEventTypes()`, `GetHandledMessageTypes()` and `GetHandledMessageEnvelopTypes()` (the spelling is as in the code). They are used to find what a service listens to, for example when subscribing to a broker.

## Collecting events from aggregates

Events are queued inside the aggregate (`Aggregate<TId>.AddDomainEvents`). Three types move them out so a unit of work can publish them.

### AggregatesDomainEventsStorage

`Squirrel.Core.Events.AggregatesDomainEventsStorage` implements `IAggregatesDomainEventsRequestStorage`. It holds a `List<IDomainEvent>` for the lifetime of one scope (one request).

| Member | Behavior |
| --- | --- |
| `AddEventsFromAggregate<T>(T aggregate)` | Dequeues the aggregate's pending events, adds them to the storage and returns them. |
| `AddEvents(IReadOnlyList<IDomainEvent> events)` | Appends the events if there is at least one. |
| `GetAllUncommittedEvents()` | Returns the live internal list, not a copy. |
| `DequeueUncommittedDomainEvents()` | Returns an immutable copy and clears the storage. |
| `ClearDomainEvents()` | Clears the storage. |

The class is not thread-safe. Use it only within one scope.

### DomainEventAccessor

`Squirrel.Core.Events.DomainEventAccessor` implements `IDomainEventsAccessor.DequeueUncommittedDomainEvents()`. It first dequeues from `IAggregatesDomainEventsRequestStorage`. If that returned nothing, it asks `IDomainEventContext.DequeueUncommittedDomainEvents()`.

```mermaid
flowchart TD
    A["DomainEventAccessor.DequeueUncommittedDomainEvents"] --> B{"Request storage has events?"}
    B -- yes --> C["Return storage events"]
    B -- no --> D["IDomainEventContext.DequeueUncommittedDomainEvents"]
    D --> E["EF DbContext: scan ChangeTracker aggregates"]
    D --> F["NullIDomainEventContext: empty list"]
```

`IDomainEventContext` defaults to `NullIDomainEventContext`, which returns an empty list. `EfDbContextBase` implements it by scanning the change tracker for `IAggregateBase` entries with pending events, and `AddPostgresDbContext` re-registers `IDomainEventContext` to resolve your `DbContext`. `NullDomainEventsAccessor` is an `IDomainEventsAccessor` that always returns an empty list; it is not registered by default and is meant for tests or hosts without persistence.

### Interceptor

`Squirrel.Core.Persistence.EfCore.Interceptors.AggregatesDomainEventsStorageInterceptor` is an EF Core `SaveChangesInterceptor`. For every tracked `IAggregateBase` that is added, modified or deleted it calls `AddEventsFromAggregate`, so events survive even if the aggregate is detached after saving. `Squirrel.Persistence.EfCore.Postgres` registers it with the other save-changes interceptors.

## When events are published

The publish call happens in the persistence layer, not in your handlers:

| Caller | When it publishes |
| --- | --- |
| `EfTxBehavior<TRequest, TResponse>` | For requests that implement `ITxRequest`: after the handler returns and before the transaction commits. |
| `EfUnitOfWork<TDbContext>.SaveChangesAsync` | Before `context.SaveChangesAsync`. |
| `EfUnitOfWork<TDbContext>.CommitTransactionAsync` | Before `context.CommitTransactionAsync`. |

Because publishing precedes the commit, mapper output written to the message store joins the same database transaction. See [Persistence](/guide/modules/core/persistence) and [Messaging](/guide/modules/core/messaging) for the other half of that flow.

## InternalEventBus

`Squirrel.Core.Events.InternalEventBus` implements `IInternalEventBus`. It is the single entry point for in-process delivery.

| Overload | Delivery |
| --- | --- |
| `Publish<T>(T eventData, ct)` where `T : class, IEvent` | `IMediator.Publish`, retried with `Policy.Handle<Exception>().RetryAsync(2)`, so up to three attempts. |
| `Publish<T>(IEnumerable<T> eventsData, ct)` | Calls the single-event overload for each item in order. |
| `Publish<T>(IMessageEnvelope<T>, ct)` where `T : class, IMessage` | `IMessagePublisher.Publish` under the injected `AsyncPolicyWrap`. |
| `Publish(IMessageEnvelopeBase, ct)` | Non-generic form; finds the generic method by reflection and caches it per message type. |
| `Publish<T>(IStreamEventEnvelope<T>, ct)` where `T : class, IDomainEvent` | `IMessagePublisher.Publish` under the `AsyncPolicyWrap`; used for events read from an event store stream. |
| `Publish(IStreamEventEnvelopeBase, ct)` | Non-generic form with the same reflection and caching. |

> [!IMPORTANT]
> A failing Mediator handler is retried two more times, and each retry runs every handler for that event again. Domain event handlers must therefore be idempotent or limited to work that can be repeated safely inside the transaction.

> [!WARNING]
> The non-generic overloads select the first generic method named `Publish` on `InternalEventBus` and invoke it with the envelope. In the current source that is the `Publish<T>(T eventData, ...)` overload, not the envelope overload. Prefer the typed `IMessageEnvelope<T>` and `IStreamEventEnvelope<T>` overloads. No test in the repository covers the non-generic ones.

`InternalEventBus` needs `IMediator`, `IMessagePublisher` and a `Polly.Wrap.AsyncPolicyWrap`. `AsyncPolicyWrap` is registered by `Squirrel.Resiliency`; `AddCoreServices()` alone does not register it, so add the [Resiliency](/guide/modules/resiliency) module or register the policy yourself.

## Registration

`builder.AddCoreServices()` (in `Squirrel.Core.Extensions.DependencyInjectionExtensions`) calls an internal `AddEvents` with the assemblies that reference `Squirrel.Core`. It registers:

| Service | Implementation | Lifetime |
| --- | --- | --- |
| `IDomainEventPublisher` | `DomainEventPublisher` | Transient |
| `IDomainNotificationEventPublisher` | `DomainNotificationEventPublisher` | Transient |
| `IInternalEventBus` | `InternalEventBus` | Transient |
| `IAggregatesDomainEventsRequestStorage` | `AggregatesDomainEventsStorage` | Scoped |
| `IDomainEventsAccessor` | `DomainEventAccessor` | Scoped |
| `IDomainEventContext` | `NullIDomainEventContext` (replaced by your `DbContext` in the EF packages) | Scoped |
| `IEventMapper`, `IIntegrationEventMapper`, `IDomainNotificationEventMapper` | Every non-abstract implementation found by Scrutor scanning, as its implemented interfaces | Scoped |

```csharp
using Squirrel.Core.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();

var app = builder.Build();
app.Run();
```

Domain event handlers are Mediator notification handlers, so they are discovered by the Mediator source generator, not by this scan.

## Testing

- Unit test aggregates without any infrastructure: call the method, then assert on `GetUncommittedDomainEvents()`.
- Test a mapper as a plain class: call `MapToIntegrationEvent` and check for `null` for unrelated events.
- To test code that depends on `IDomainEventsAccessor` without persistence, register `NullDomainEventsAccessor` or use `AggregatesDomainEventsStorage` directly with `AddEventsFromAggregate`.

```csharp
using Shouldly;

public class OrderTests
{
    [Fact]
    public void Should_RaiseOrderCreated_When_OrderIsPlaced()
    {
        var order = Order.Place(Guid.NewGuid(), 25m);

        var events = order.GetUncommittedDomainEvents();

        events.Count.ShouldBe(1);
        events[0].ShouldBeOfType<OrderCreated>();
    }
}
```

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Handler never runs | The domain event was never published because no unit of work, `ITxRequest` behavior or interceptor dequeued it; or `IMediator` is the default `NullMediator` registered by `AddCoreServices()`. |
| Integration event not stored | No mapper returned a non-null event, the domain event lacks `IHaveExternalEvent`, or a single-purpose mapper was ignored because an `IEventMapper` is registered. |
| Handler runs more than once | `InternalEventBus` retried after a failure in another handler for the same event. |
| `DomainEventAccessor` returns an empty list | The DbContext does not implement `IDomainEventContext` in the container, or events were already dequeued. |
| Notification marker throws | See the warning about the abstract `DomainNotificationEventWrapper` above. |

## Usage scenarios

The events module has no options class, so scenarios differ by which pieces you wire, not by configuration keys. No `appsettings.json` or environment variables are involved.

### Aggregate and handler only (in-process side effects)

Use this when a state change must trigger work in the same service and the same transaction, such as reserving stock.

```csharp
public class Order : Aggregate<Guid>
{
    public static Order Place(Guid customerId, decimal total)
    {
        var order = new Order { Id = Guid.NewGuid() };
        order.AddDomainEvents(new OrderCreated(order.Id, customerId, total));
        return order;
    }
}
```

Pair it with the `ReserveStockOnOrderCreated` handler above. Why this configuration: no mappers means nothing is written to the message store, so this is the cheapest option and has no broker dependency.

### Publishing an integration event with a combined mapper

Use `IEventMapper` when other services must learn about the order. The `OrderEventMapper` shown earlier returns an `OrderCreatedIntegrationEvent`, which the publisher wraps in an envelope and stores for the outbox. Why this configuration: the integration contract stays separate from the domain event, so you can change the domain model without breaking subscribers. The trade-off is one extra mapper and one extra record per outward-facing event.

### Integration event without a mapper

Add the `IHaveExternalEvent` marker to the domain event when the subscriber contract is the domain event itself.

```csharp
using Squirrel.Abstractions.Messages;
using Squirrel.Core.Events.Internal;

public record OrderShipped(Guid OrderId) : DomainEvent, IHaveExternalEvent;
```

The publisher wraps it in `IntegrationEventWrapper<OrderShipped>` and stores it. Why this configuration: no mapper code, but the domain event's shape becomes a public contract.

### Separate mappers for integration and notification events

Register an `IIntegrationEventMapper` and an `IDomainNotificationEventMapper` as two classes when different teams own them. Make sure no class implements `IEventMapper`; one such registration makes the publisher ignore both single-purpose mappers. Why this configuration: smaller classes with one reason to change, at the cost of that all-or-nothing selection rule.

### Tests without a database

Register `NullDomainEventsAccessor` as `IDomainEventsAccessor` in a test host, and assert on aggregate events directly. Why this configuration: nothing is dequeued or published, so tests are fast and need no message store.

## Next steps

- [Domain modeling](/guide/modules/core/domain-modeling) for aggregates and the `AddDomainEvents` method.
- [Messaging](/guide/modules/core/messaging) for envelopes, the outbox and message publishing.
- [Persistence](/guide/modules/core/persistence) for the unit of work and the transaction behavior that publish events.
- [Events and messaging](/guide/concepts/events-and-messaging) for the concepts behind the three event kinds.
