---
title: Event sourcing with Marten
description: Use Marten on PostgreSQL as the Squirrel event store. Registration, options, schemas, the async subscription that forwards events to the internal event bus, daemon behavior, and known gaps to verify.
---

# Event sourcing with Marten

`Squirrel.Persistence.Marten` plugs [Marten](https://martendb.io) into Squirrel's event sourcing. It implements `IEventStore` with `MartenEventStore`, configures a Marten document store on PostgreSQL, and adds an asynchronous projection that publishes every stored event to the `IInternalEventBus`, so read projections and other handlers react to new events.

## At a glance

- **Package:** `Squirrel.Persistence.Marten` (references `Squirrel.Core`, `Squirrel.OpenTelemetry`, `Squirrel.Persistence.EfCore.Postgres`, `Marten`)
- **Namespaces:** `Squirrel.Persistence.Marten`, `Squirrel.Persistence.Marten.Extensions`, `Squirrel.Persistence.Marten.Subscriptions`
- **Install:** `dotnet add package Squirrel.Persistence.Marten`
- **Registration:** `services.AddMartenDb(configuration, configureOptions, configurator, scanAssemblies)`
- **Options:** `MartenOptions` (section `MartenOptions`)
- **Key types:** `MartenEventStore`, `MartenSubscription`, `MartenEventsConsumer`, `MartenIdGenerator`, `MartenSerializationExtensions`
- **Related:** [Core event sourcing](/guide/modules/core/event-sourcing), [EventStoreDB](/guide/modules/persistence-eventstoredb)

## Architecture

```mermaid
flowchart LR
    H[Command handler] --> AS[IAggregateStore]
    AS --> ES[MartenEventStore]
    ES -->|Append, SaveChanges| PG[(PostgreSQL<br/>Marten event tables)]
    PG -->|async daemon| SUB[MartenSubscription]
    SUB --> C[MartenEventsConsumer]
    C -->|IStreamEventEnvelope| BUS[IInternalEventBus]
    BUS --> P[Read projections and handlers]
```

Writes go through `IAggregateStore` (see [Core event sourcing](/guide/modules/core/event-sourcing)) to `MartenEventStore`, which appends envelopes to a Marten stream and commits with `IDocumentSession.SaveChangesAsync`. Reads of the stream come back as envelopes. The async daemon then hands newly committed events to `MartenSubscription`, which forwards each one to the internal event bus within an OpenTelemetry consumer activity.

## Registration

```csharp
public static IServiceCollection AddMartenDb(
    this IServiceCollection services,
    IConfiguration configuration,
    Action<StoreOptions>? configureOptions = null,
    Action<MartenOptions>? configurator = null,
    params Assembly[] scanAssemblies)
```

| Parameter | Purpose |
| --- | --- |
| `configuration` | Source for the `MartenOptions` section. |
| `configureOptions` | Receives Marten `StoreOptions` last, so it can override the defaults below. |
| `configurator` | Mutates `MartenOptions` after binding. |
| `scanAssemblies` | Assemblies scanned by `AddEventSourcing` for read projections. When empty, the calling assembly is scanned. |

```csharp
builder.AddCoreServices();   // Core services such as IInternalEventBus
builder.Services.AddMartenDb(
    builder.Configuration,
    scanAssemblies: typeof(OrderSummaryProjection).Assembly);
```

### What it does

1. Binds `MartenOptions` and registers it as validated options.
2. Calls `AddEventSourcing<MartenEventStore>(assemblies)` (see the note on lifetimes below).
3. Calls Marten's `AddMarten` with these defaults:
   - `Connection` set to `MartenOptions.ConnectionString`.
   - `AutoCreateSchemaObjects = CreateOrUpdate`.
   - Event schema from `SchemaName` or `WriteModelSchema`, document schema from `SchemaName` or `ReadModelSchema`.
   - Newtonsoft serialization with enums as strings and non-public members stored.
   - The `MartenSubscription` async projection named `MartenSubscription`.
   - Causation id, correlation id and headers metadata, when `UseMetadata` is `true`.
   - Then your `configureOptions`.
4. Adds `UseLightweightSessions()`, `ApplyAllDatabaseChangesOnStartup()` and `AddAsyncDaemon(DaemonMode.Solo)`.

## Options

| Setting | Env variable | Default | Effect |
| --- | --- | --- | --- |
| `MartenOptions:ConnectionString` | `MartenOptions__ConnectionString` | none | PostgreSQL connection string for Marten. |
| `MartenOptions:WriteModelSchema` | `MartenOptions__WriteModelSchema` | `public` | Schema for event tables. |
| `MartenOptions:ReadModelSchema` | `MartenOptions__ReadModelSchema` | `public` | Schema for document tables. |
| `MartenOptions:UseMetadata` | `MartenOptions__UseMetadata` | `true` | Enables causation id, correlation id and headers on events. |
| `MartenOptions:ShouldRecreateDatabase` | `MartenOptions__ShouldRecreateDatabase` | `false` | Declared but not read. No effect. |
| `MartenOptions:DaemonMode` | `MartenOptions__DaemonMode` | `Disabled` | Declared but not read. The daemon always runs as `Solo`. |
| `SchemaName` (plain environment variable, no section) | `SchemaName` | unset | When set, overrides both schemas. |

```json
{
  "MartenOptions": {
    "ConnectionString": "Host=localhost;Database=orders;Username=app;Password=<secret>",
    "WriteModelSchema": "orders_write",
    "ReadModelSchema": "orders_read",
    "UseMetadata": true
  }
}
```

```bash
MartenOptions__ConnectionString=Host=localhost;Database=orders;Username=app;Password=<secret>
MartenOptions__WriteModelSchema=orders_write
MartenOptions__ReadModelSchema=orders_read
MartenOptions__UseMetadata=true
SchemaName=orders          # optional, overrides both schemas
```

> [!WARNING]
> `AutoCreate.CreateOrUpdate` and `ApplyAllDatabaseChangesOnStartup` let the application alter the database schema at startup. That is convenient in development. In production, prefer to generate and review migrations, and run them with a deployment step (override with `configureOptions`).

## The event store

`MartenEventStore` implements `IEventStore` over a Marten `IDocumentSession`.

| Method | Behavior |
| --- | --- |
| `StreamExists(streamId)` | Marten `FetchStreamStateAsync`, true when a state exists. |
| `GetStreamEventsAsync(streamId, from, ...)` | Reads raw events for the stream key with version at or above `from`, then keeps the data that are `IStreamEventEnvelopeBase`. |
| `AppendEventAsync(streamId, event)` | Appends one envelope. Returns `AppendResult(-1, count of already stored events)`. |
| `AppendEventAsync` and `AppendEventsAsync` with `ExpectedStreamVersion` | Appends with Marten's expected version, then returns `AppendResult(-1, expected + count)`. Marten raises an `EventStreamUnexpectedMaxEventIdException` on `CommitAsync` when the version differs. |
| `AggregateStreamAsync` | Calls Marten's `AggregateStreamAsync<TAggregate>` from the requested version. |
| `CommitAsync` | `IDocumentSession.SaveChangesAsync`. |

`MartenIdGenerator.New()` returns a COMB Guid (`CombGuidIdGeneration.NewGuid()`), which sorts well in PostgreSQL indexes.

### Things to verify before you rely on it

> [!WARNING]
> **String stream ids.** `MartenEventStore` appends and reads with string stream ids, but `AddMartenDb` does not set `StreamIdentity.AsString`. Marten's default stream identity is Guid, and Marten rejects string keys with a Guid-identity store. Set it in `configureOptions`: `o => o.Events.StreamIdentity = StreamIdentity.AsString`.

> [!WARNING]
> **Lifetimes.** `AddEventSourcing` registers the store as a singleton, while `MartenEventStore` takes a scoped `IDocumentSession`. This is a captive dependency: with scope validation on (the Development default) resolving the store fails, and without validation one session would be shared across all requests. Check your host's behavior and, if needed, register your own scoped store and `AggregateStore` wiring.

> [!NOTE]
> **Aggregation.** `AggregateStreamAsync` ignores `defaultAggregateState` and `fold` and delegates to Marten, and events are stored as `IStreamEventEnvelopeBase` objects, so Marten sees the envelope as the event type rather than your domain event. Validate loading an aggregate end to end in a test.

> [!NOTE]
> **Paging.** `GetStreamEventsAsync` accepts `maxCount` but does not apply it.

> [!NOTE]
> **Metadata off.** `MartenEventsConsumer` reads `@event.Headers` for trace context. With `UseMetadata = false`, Marten does not populate headers, and the consumer may throw on a null value. Keep `UseMetadata` on, or test with it off.

## The subscription

`MartenSubscription` is a Marten `IProjection` registered with `ProjectionLifecycle.Async`. Its synchronous `Apply` throws `NotImplementedException` on purpose, since it only works in async mode. `ApplyAsync` calls each `IMartenEventsConsumer`. The built-in `MartenEventsConsumer`:

1. Extracts the trace context from the event headers.
2. Starts a consumer activity (`DiagnosticsConstant.Components.Consumer` + `MartenEventsConsumer/ConsumeAsync`) tagged with the event type and name.
3. Converts the Marten event to a stream envelope through `ToStreamEvent` (`StreamEventMetadata` with event id, version and sequence).
4. Publishes it with `IInternalEventBus.Publish`.

Delivery is at least once. If a handler throws, the exception is logged and rethrown, and Marten retries according to its daemon policy. Handlers must be idempotent.

### Daemon mode

`AddAsyncDaemon(DaemonMode.Solo)` makes every application instance assume it is the only one running the daemon. With several instances in production you want one active daemon (Marten's `HotCold` mode). Because `MartenOptions.DaemonMode` is not read, override it through your own Marten registration if you scale out.

## Usage scenarios

### 1. Local development

```csharp
builder.AddCoreServices();
builder.Services.AddMartenDb(
    builder.Configuration,
    configureOptions: o => o.Events.StreamIdentity = StreamIdentity.AsString,
    scanAssemblies: typeof(Program).Assembly);
```

```bash
MartenOptions__ConnectionString=Host=localhost;Database=orders;Username=postgres;Password=postgres
```

Why this configuration: schema is created automatically, and `StreamIdentity.AsString` matches the string stream ids Squirrel uses.

### 2. Separate write and read schemas

```bash
MartenOptions__WriteModelSchema=orders_write
MartenOptions__ReadModelSchema=orders_read
```

Why this configuration: keeps event tables apart from projection documents, which simplifies permissions and backups.

### 3. A schema per test run

```bash
SchemaName=test_42
```

Why this configuration: the `SchemaName` environment variable overrides both schemas, so parallel test runs do not clash. Drop the schema after the run.

### 4. Custom Marten settings

```csharp
builder.Services.AddMartenDb(
    builder.Configuration,
    configureOptions: o =>
    {
        o.Events.StreamIdentity = StreamIdentity.AsString;
        o.AutoCreateSchemaObjects = AutoCreate.None;      // production: migrations are applied separately
        o.Events.MetadataConfig.CausationIdEnabled = true;
    },
    configurator: o => o.UseMetadata = true);
```

Why this configuration: `configureOptions` runs last so it wins. Setting `AutoCreate.None` stops runtime schema changes, but note `ApplyAllDatabaseChangesOnStartup` is still registered.

### 5. Add your own consumer

Implement `IMartenEventsConsumer` and register the subscription yourself with your consumers (add it through `configureOptions` with `o.Projections.Add(...)`) when you want to forward events to something other than the internal bus, for example to an external broker.

Why this configuration: the built-in consumer publishes only to the internal bus.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Marten throws about stream identity | `StreamIdentity` is Guid. Set `AsString`. |
| `Cannot consume scoped service` at startup | Singleton store and scoped session. See lifetimes above. |
| Events stored but projections never update | The async daemon is not running or the subscription threw. Check logs for `Error while processing Marten Subscription`. |
| Version conflict on commit | Concurrent write with a stale expected version. Reload and retry. |
| `NullReferenceException` in the consumer | `UseMetadata` is false and events have no headers. |
| Schema changes at startup in production | `CreateOrUpdate` is the default. Override with `configureOptions`. |

## Next steps

- [Core event sourcing](/guide/modules/core/event-sourcing) for aggregates and the aggregate store.
- [EventStoreDB](/guide/modules/persistence-eventstoredb) for the alternative event store.
- [Events](/guide/modules/core/events) for the internal event bus and handlers.
- [OpenTelemetry](/guide/modules/opentelemetry) for trace export.
