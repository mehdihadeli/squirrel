---
title: Event sourcing
description: Concepts behind event sourcing in Squirrel, event-sourced aggregates, the aggregate store, streams, optimistic concurrency, projections, and a comparison of the Marten and EventStoreDB stores.
---

# Event sourcing

Event sourcing stores **what happened** instead of the current state. An aggregate's state is rebuilt by replaying its events. Squirrel supplies the aggregate base class, aggregate store, event store contract, an in-memory store, read projections, and adapters for Marten and EventStoreDB.

## Concepts

| Term | Meaning |
| --- | --- |
| Event | An immutable fact in the past tense, for example `OrderPlaced`. |
| Stream | The ordered events of one aggregate instance. |
| Aggregate | Rebuilds state from its stream and decides new events. |
| Version | Position in the stream, used for optimistic concurrency. |
| Projection | A read model built by handling events. |
| Snapshot | Optional cached state to shorten replay. Not part of Squirrel core. |

```mermaid
sequenceDiagram
    participant H as Command handler
    participant S as AggregateStore
    participant ES as IEventStore
    H->>S: Load aggregate by id
    S->>ES: Read stream
    ES-->>S: events
    S-->>H: aggregate (events folded)
    H->>H: call aggregate method, new events queued
    H->>S: Store aggregate
    S->>ES: Append events, expected version
    ES-->>S: new version
    S->>S: run read projections
```

## Writing an aggregate

Derive from `EventSourcedAggregate<TId>`, change state only by calling `ApplyEvent`, and write an `Apply` method per event:

```csharp
public class Order : EventSourcedAggregate<Guid>
{
    public static Order Place(Guid customerId)
    {
        var order = new Order { Id = Guid.NewGuid() };
        order.ApplyEvent(new OrderPlaced(order.Id, customerId));
        return order;
    }

    internal void Apply(OrderPlaced @event) => CustomerId = @event.CustomerId;
    public Guid CustomerId { get; private set; }
}
```

Full example, version semantics and the `Id` caveat for rehydrated aggregates are in [Core event sourcing](/guide/modules/core/event-sourcing).

## Optimistic concurrency

Each store call carries an **expected stream version**. If another writer appended in between, the append fails and you retry by reloading and re-running the command. Options in Squirrel: `NoStream` (new stream only), `Any` (no check), or an exact revision.

## Read side

Events are published to projections after they are appended. Core provides `IHaveReadProjection` and a publisher that runs them. For asynchronous projections:

- **EventStoreDB**: the `$all` subscription forwards events with a checkpoint, see [EventStoreDB](/guide/modules/persistence-eventstoredb).
- **Marten**: projections and the async daemon, see [Marten](/guide/modules/persistence-marten).

Design projections to be **idempotent** and **rebuildable**: dropping and replaying events must give the same result.

## Choosing a store

| | In-memory (Core) | Marten | EventStoreDB |
| --- | --- | --- | --- |
| Use | Tests, local | Apps already on PostgreSQL | Dedicated event store |
| Registration | `AddEventSourcing<InMemoryEventStore>` | Marten registration | `AddEventStoreDb()` |
| Subscriptions | none | Marten projections | `AddEventStoreDbSubscriptionToAll()` |
| Known gaps | volatile | see its page | see its page |

## Event design

- Name events in the past tense and keep them small and specific.
- Never change the meaning of a published event. Add a new type instead.
- Include the aggregate id and the data needed by projections.
- Keep type names stable: stores map event type names back to .NET types.
- Avoid PII in events when you cannot delete them. Consider crypto-shredding.

## Usage scenarios

### 1. Prototype with the in-memory store

Register the in-memory event store, write the aggregate and handlers, test behavior without infrastructure.

### 2. Production on EventStoreDB

`AddEventStoreDb`, one subscription per read model service with its own `SubscriptionId`.

### 3. Production on Marten

Same aggregate code, different registration and storage, events in PostgreSQL.

### 4. Rebuild a projection

Use a new `SubscriptionId` (EventStoreDB) so the projection replays from the start.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `Can't find 'Apply' method` | Missing `Apply` overload for the event type. |
| Wrong expected version | Another writer appended first. Reload and retry. |
| Loaded aggregate has empty `Id` | See the `Id` note in [Core event sourcing](/guide/modules/core/event-sourcing). |
| Projection stale | Subscription not running or checkpoint stuck. |

## Next steps

- [Core event sourcing](/guide/modules/core/event-sourcing)
- [Marten](/guide/modules/persistence-marten)
- [EventStoreDB](/guide/modules/persistence-eventstoredb)
- [Persistence patterns](/guide/concepts/persistence-patterns)
