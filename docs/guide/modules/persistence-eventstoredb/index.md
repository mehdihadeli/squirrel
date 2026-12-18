---
title: Event sourcing with EventStoreDB
description: Use EventStoreDB over gRPC as the Squirrel event store. Registration, options, the subscription to all with checkpoints, serialization, Aspire hosting and known gaps to verify.
---

# Event sourcing with EventStoreDB

`Squirrel.Persistence.EventStoreDB` implements Squirrel's `IEventStore` on [EventStoreDB](https://www.eventstore.com) through the gRPC client. It also provides an optional background subscription to the `$all` stream that forwards every event to the internal event bus and the read-projection publisher, with checkpoints so it can resume after a restart.

## At a glance

- **Package:** `Squirrel.Persistence.EventStoreDB`
- **Namespaces:** `Squirrel.Persistence.EventStoreDB`, `Squirrel.Persistence.EventStoreDB.Extensions`, `Squirrel.Persistence.EventStoreDB.Subscriptions`
- **Install:** `dotnet add package Squirrel.Persistence.EventStoreDB`
- **Registration:** `builder.AddEventStoreDb(connectionStringName)` and `builder.AddEventStoreDbSubscriptionToAll(checkpointToEventStoreDb)`
- **Options:** `EventStoreDbOptions` (section `EventStoreDbOptions`)
- **Key types:** `EventStoreDbEventStore`, `EventStoreDbSubscriptionToAll`, `ISubscriptionCheckpointRepository`, `EventStoreDbSubscriptionCheckPointRepository`, `InMemorySubscriptionCheckpointRepository`
- **Related:** [Core event sourcing](/guide/modules/core/event-sourcing), [Marten](/guide/modules/persistence-marten)

## Architecture

```mermaid
flowchart LR
    H[Command handler] --> AS[IAggregateStore]
    AS --> ES[EventStoreDbEventStore]
    ES -->|AppendToStream gRPC| DB[(EventStoreDB)]
    DB -->|SubscribeToAll| SUB[EventStoreDbSubscriptionToAll<br/>hosted service]
    SUB --> BUS[IInternalEventBus]
    SUB --> PP[IReadProjectionPublisher]
    SUB -->|checkpoint| CP[(checkpoint stream)]
```

Writes go through `IAggregateStore` (see [Core event sourcing](/guide/modules/core/event-sourcing)) to `EventStoreDbEventStore`. Every append is sent to EventStoreDB immediately, so `CommitAsync` does nothing. The subscription hosted service reads new events and publishes them in-process.

## Registration

```csharp
public static IHostApplicationBuilder AddEventStoreDb(
    this IHostApplicationBuilder builder,
    string? connectionStringName = null)

public static IServiceCollection AddEventStoreDbSubscriptionToAll(
    this IHostApplicationBuilder builder,
    bool checkpointToEventStoreDb = true)
```

```csharp
builder.AddCoreServices();
builder.AddEventStoreDb();                           // client + event store
builder.AddEventStoreDbSubscriptionToAll();          // optional background subscription
```

### What AddEventStoreDb registers

| Service | Notes |
| --- | --- |
| `EventStoreDbOptions` | Bound from configuration. |
| `EventStoreClient` | Singleton. Built from `GrpcConnectionString`, or by Aspire when a connection name has a value. |
| `IAggregateStore`, `EventStoreDbEventStore`, `IEventStore`, projection publisher | Through `AddEventSourcing<EventStoreDbEventStore>()` with default assembly scanning. |
| `ISubscriptionCheckpointRepository` as `EventStoreDbSubscriptionCheckPointRepository` | Transient, only when `UseInternalCheckpointing` is `true`. |
| Health check `EventStore.Client` (tag `live`) | Direct path only, unless `DisableHealthChecks`. |
| OpenTelemetry EventStoreDB client instrumentation | Direct path only, unless `DisableTracing`. |

### What AddEventStoreDbSubscriptionToAll registers

The hosted service `EventStoreDbSubscriptionToAll`, and, when `checkpointToEventStoreDb` is `true`, the EventStoreDB checkpoint repository (via `TryAddTransient`).

### Connection selection

| Case | Behavior |
| --- | --- |
| No name, or the name has no value in `ConnectionStrings` | Creates a client from the derived `GrpcConnectionString`. |
| A name with a value in `ConnectionStrings` | Aspire's `AddEventStoreClient(name)` owns the client, health check and tracing. |

## Options

| Setting | Env variable | Default | Effect |
| --- | --- | --- | --- |
| `EventStoreDbOptions:Host` | `EventStoreDbOptions__Host` | none | Server host for the derived strings. |
| `EventStoreDbOptions:HttpPort` | `EventStoreDbOptions__HttpPort` | `2113` | HTTP and gRPC port. |
| `EventStoreDbOptions:TcpPort` | `EventStoreDbOptions__TcpPort` | `1113` | Only used by the derived `TcpConnectionString`, which nothing in the package reads. |
| `EventStoreDbOptions:UseInternalCheckpointing` | `EventStoreDbOptions__UseInternalCheckpointing` | `true` | Registers the EventStoreDB checkpoint repository in `AddEventStoreDb`. |
| `EventStoreDbOptions:DisableHealthChecks` | `EventStoreDbOptions__DisableHealthChecks` | `false` | Skips the health check. |
| `EventStoreDbOptions:DisableTracing` | `EventStoreDbOptions__DisableTracing` | `false` | Skips tracing instrumentation. |
| `EventStoreDbOptions:SubscriptionOptions:SubscriptionId` | `EventStoreDbOptions__SubscriptionOptions__SubscriptionId` | `default` | Identity of the subscription and the checkpoint stream name. |
| `EventStoreDbOptions:SubscriptionOptions:ResolveLinkTos` | `EventStoreDbOptions__SubscriptionOptions__ResolveLinkTos` | `false` | Resolve link events. |
| `EventStoreDbOptions:SubscriptionOptions:IgnoreDeserializationErrors` | `EventStoreDbOptions__SubscriptionOptions__IgnoreDeserializationErrors` | `true` | Skip events that cannot be deserialized instead of failing. |

Derived values (read-only properties):

| Property | Format |
| --- | --- |
| `GrpcConnectionString` | `esdb://{Host}:{HttpPort}?tls=false` |
| `TcpConnectionString` | `tcp://{Host}:{TcpPort}?tls=false` |
| `HttpConnectionString` | `http://{Host}:{HttpPort}` |

```json
{
  "EventStoreDbOptions": {
    "Host": "localhost",
    "HttpPort": 2113,
    "UseInternalCheckpointing": true,
    "SubscriptionOptions": {
      "SubscriptionId": "orders-read-models",
      "ResolveLinkTos": false,
      "IgnoreDeserializationErrors": true
    }
  }
}
```

```bash
EventStoreDbOptions__Host=localhost
EventStoreDbOptions__HttpPort=2113
EventStoreDbOptions__SubscriptionOptions__SubscriptionId=orders-read-models
```

> [!WARNING]
> **TLS is always off.** The derived `GrpcConnectionString` ends with `?tls=false`, and there is no option for credentials or TLS. This suits a local insecure container. For a secured cluster or a cloud service, provide the connection through Aspire (`ConnectionStrings__<name>`) or register your own `EventStoreClient` before calling `AddEventStoreDb`, because the client is registered with `TryAddSingleton`.

> [!WARNING]
> **SubscriptionOptions must exist in configuration.** The property has no default instance (`null`). If the `SubscriptionOptions` section is absent, the subscription service throws a `NullReferenceException` when it reads `SubscriptionId`. Always set at least one key in that section, as above.

## The event store

`EventStoreDbEventStore` implements `IEventStore` on `EventStoreClient`.

| Method | Behavior |
| --- | --- |
| `StreamExists` | Reads one event; true when the read state is `Ok`. |
| `GetStreamEventsAsync(streamId, from, maxCount)` | Reads forwards from the position and converts to envelopes. |
| `AppendEventAsync(streamId, event)` | Appends one event expecting the stream not to exist (`NoStream`). |
| `AppendEventAsync` and `AppendEventsAsync` with `ExpectedStreamVersion` | `NoStream`, `Any`, or an exact revision. Returns `AppendResult(commitPosition, nextExpectedRevision)`. |
| `AggregateStreamAsync` | Returns `null` when the stream is not found, otherwise reads events, deserializes each and calls your `fold`, then returns the aggregate you passed in. |
| `CommitAsync` | No operation, appends are already committed. |

> [!WARNING]
> `AppendEventAsync(streamId, event)` without an expected version always uses `NoStream`, so it fails with a wrong-expected-version error on an existing stream. Use the overload that takes an `ExpectedStreamVersion` (`Any` or the loaded version) for existing streams. `AggregateStore` in Core passes an expected version, see [Core event sourcing](/guide/modules/core/event-sourcing).

### Serialization

Events are stored as JSON with Newtonsoft (default settings, not the Squirrel serializer settings). The EventStoreDB event type is `TypeMapper.AddFullTypeName(type)`, and the event is deserialized back by `TypeMapper.GetType(eventType)`, so the event class must remain resolvable by its full name. The event metadata is the JSON of `StreamEventMetadata`. Renaming or moving an event type breaks old streams unless you keep a type mapping.

## The subscription to all

`EventStoreDbSubscriptionToAll` is a `BackgroundService`:

1. Loads the checkpoint for `SubscriptionId` (null means start of `$all`).
2. Subscribes to `$all` starting after that position, excluding system events.
3. For each event: ignores empty-data events and checkpoint events, converts it to a stream envelope (skipping or failing on deserialization errors per `IgnoreDeserializationErrors`), publishes it to `IInternalEventBus`, then to `IReadProjectionPublisher`, then stores the checkpoint.
4. On a dropped subscription, it logs, and unless the cause is a cancel, it resubscribes in a loop with a random delay of 1 to 2 seconds until it succeeds.

Delivery is at least once. A crash between publishing and storing the checkpoint replays the event on restart, so handlers and projections must be idempotent.

### Checkpoint repositories

| Implementation | Storage | Registration |
| --- | --- | --- |
| `EventStoreDbSubscriptionCheckPointRepository` | A `CheckpointStored` event in stream `checkpoint_{SubscriptionId}`, with stream `maxCount` 1. | Automatic when `UseInternalCheckpointing` is `true` or `checkpointToEventStoreDb` is `true`. |
| `InMemorySubscriptionCheckpointRepository` | A dictionary in process. Lost on restart, so the subscription starts from the beginning. | Not registered by the package. Register it yourself. |
| Your own `ISubscriptionCheckpointRepository` | Database, file, anywhere. | Register it before `AddEventStoreDbSubscriptionToAll`. The package uses `TryAdd`. |

`ISubscriptionCheckpointRepository` has two methods: `Load(subscriptionId, ct)` returning `ulong?`, and `Store(subscriptionId, position, ct)`.

> [!NOTE]
> The checkpoint is written after every event, which is one extra append per event. For high volume, implement a repository that batches or stores less often.

## Usage scenarios

### 1. Local development with a container

```csharp
builder.AddCoreServices();
builder.AddEventStoreDb();
builder.AddEventStoreDbSubscriptionToAll();
```

```bash
EventStoreDbOptions__Host=localhost
EventStoreDbOptions__SubscriptionOptions__SubscriptionId=default
```

Why this configuration: runs against an insecure single node (`tls=false`), with checkpoints in EventStoreDB.

### 2. Aspire-hosted

```csharp
// AppHost
var es = builder.AddAspireEventStore("eventstore", persistenceEnabled: true);
builder.AddProject<Projects.Orders>("orders").WithReference(es);
```

```csharp
// Service
builder.AddEventStoreDb(connectionStringName: "eventstore");
builder.AddEventStoreDbSubscriptionToAll();
```

Why this configuration: Aspire injects `ConnectionStrings__eventstore` and owns the client, health check and tracing. `AddAspireEventStore` runs the container with insecure mode and an in-memory database by default (`useMemoryDb: true`), so pass `useMemoryDb: false` together with `persistenceEnabled` when you need data to survive restarts. Set the `SubscriptionOptions` section as well.

### 3. Write side only, no subscription

```csharp
builder.AddEventStoreDb();
```

Why this configuration: a command-side service that only appends events. Another service runs the subscription and builds read models.

### 4. In-memory checkpoints for tests

```csharp
builder.Services.AddSingleton<ISubscriptionCheckpointRepository, InMemorySubscriptionCheckpointRepository>();
builder.AddEventStoreDbSubscriptionToAll(checkpointToEventStoreDb: false);
```

```bash
EventStoreDbOptions__UseInternalCheckpointing=false
```

Why this configuration: tests do not leave checkpoint streams behind. The subscription replays from the start on each run.

### 5. Shared database, several modules

Keep `IgnoreDeserializationErrors` at `true` and give every module its own `SubscriptionId`. Why this configuration: events from other modules cannot be deserialized by this module, and are skipped with a warning.

### 6. Unique subscription per deployment slot

```bash
EventStoreDbOptions__SubscriptionOptions__SubscriptionId=orders-v2
```

Why this configuration: a new id has no checkpoint, so it rebuilds read models from the beginning without touching the old subscription's checkpoint.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `NullReferenceException` in the subscription | `SubscriptionOptions` section missing. |
| `WrongExpectedVersionException` on append | Used the overload without an expected version on an existing stream. |
| Subscription never receives events | Host or port wrong, TLS mismatch, or the subscription service is not registered. |
| Events replay after every restart | In-memory checkpoint repository, or `UseInternalCheckpointing` false without another repository. |
| `Unable to resolve ISubscriptionCheckpointRepository` | Neither checkpoint option nor a custom repository was registered. |
| `Couldn't deserialize event` warnings | An event type was renamed, or the event belongs to another module. |

## Next steps

- [Core event sourcing](/guide/modules/core/event-sourcing) for aggregates and the aggregate store.
- [Marten](/guide/modules/persistence-marten) for the PostgreSQL alternative.
- [Aspire integrations](/guide/modules/aspire-integrations) for AppHost helpers.
- [Health checks](/guide/modules/health-check) and [OpenTelemetry](/guide/modules/opentelemetry).
