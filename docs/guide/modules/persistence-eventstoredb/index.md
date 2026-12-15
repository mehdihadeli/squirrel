# Squirrel.Persistence.EventStoreDB

`Squirrel.Persistence.EventStoreDB` registers an EventStoreDB client and event store, plus an optional subscription to the `$all` stream that forwards events to the internal event bus.

Use this package when you want:

- Event sourcing on EventStoreDB over gRPC.
- A subscription to all events, with checkpoints stored either in EventStoreDB or in the application.
- EventStoreDB tracing and health checks.

## What gets registered

`AddEventStoreDb` registers these services:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `EventStoreClient` | Singleton | Created from `GrpcConnectionString`, or injected by Aspire. |
| `EventStoreDbEventStore` | Event sourcing | Event store used by `AddEventSourcing`. |
| `ISubscriptionCheckpointRepository` | Transient | `EventStoreDbSubscriptionCheckPointRepository`, when `UseInternalCheckpointing` is `true`. |
| Health check `EventStore.Client` | Health check | Added unless `DisableHealthChecks` is `true`. |
| OpenTelemetry tracing | Tracing | `AddEventStoreClientInstrumentation`, unless `DisableTracing` is `true`. |

`AddEventStoreDbSubscriptionToAll` registers the hosted service `EventStoreDbSubscriptionToAll`.

## Install

```bash
dotnet add package Squirrel.Persistence.EventStoreDB
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddEventStoreDb();
builder.AddEventStoreDbSubscriptionToAll(checkpointToEventStoreDb: true);
```

`AddEventStoreDb` parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `connectionStringName` | `null` | Name of a connection string to use, for example one injected by Aspire. |

`AddEventStoreDbSubscriptionToAll` parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `checkpointToEventStoreDb` | `true` | When `true`, registers the EventStoreDB checkpoint repository. |

### How the connection is chosen

| Case | Behavior |
| --- | --- |
| `connectionStringName` is set and a connection string with that name exists | Calls Aspire's `AddEventStoreClient(name)`. Aspire owns the client, health check, and instrumentation settings. |
| Otherwise | Creates an `EventStoreClient` from `EventStoreDbOptions:GrpcConnectionString`. Throws if it is null. |

## Configuration

Options bind from the `EventStoreDbOptions` section. Each setting can also be set with an environment variable, using `__` between levels.

| Setting | Environment variable | Default | Purpose |
| --- | --- | --- | --- |
| `EventStoreDbOptions:Host` | `EventStoreDbOptions__Host` | none | Server host name. Used to build the connection strings. |
| `EventStoreDbOptions:HttpPort` | `EventStoreDbOptions__HttpPort` | `2113` | HTTP and gRPC port. The gRPC connection string uses it. |
| `EventStoreDbOptions:TcpPort` | `EventStoreDbOptions__TcpPort` | `1113` | TCP port. Only the derived `TcpConnectionString` uses it. |
| `EventStoreDbOptions:UseInternalCheckpointing` | `EventStoreDbOptions__UseInternalCheckpointing` | `true` | Registers the EventStoreDB checkpoint repository. |
| `EventStoreDbOptions:DisableHealthChecks` | `EventStoreDbOptions__DisableHealthChecks` | `false` | Skips the `EventStore.Client` health check. |
| `EventStoreDbOptions:DisableTracing` | `EventStoreDbOptions__DisableTracing` | `false` | Skips the EventStoreDB tracing instrumentation. |
| `EventStoreDbOptions:SubscriptionOptions:SubscriptionId` | `EventStoreDbOptions__SubscriptionOptions__SubscriptionId` | `default` | Subscription identifier. |
| `EventStoreDbOptions:SubscriptionOptions:ResolveLinkTos` | `EventStoreDbOptions__SubscriptionOptions__ResolveLinkTos` | `false` | Resolves link events in the subscription. |
| `EventStoreDbOptions:SubscriptionOptions:IgnoreDeserializationErrors` | `EventStoreDbOptions__SubscriptionOptions__IgnoreDeserializationErrors` | `true` | Skips events that fail to deserialize. |

The connection strings are derived, not configured:

| Derived value | Format |
| --- | --- |
| `GrpcConnectionString` | `esdb://{Host}:{HttpPort}?tls=false` |
| `TcpConnectionString` | `tcp://{Host}:{TcpPort}?tls=false` |
| `HttpConnectionString` | `http://{Host}:{HttpPort}` |

Example `appsettings.json`:

```json
{
  "EventStoreDbOptions": {
    "Host": "localhost",
    "HttpPort": 2113,
    "UseInternalCheckpointing": true,
    "SubscriptionOptions": {
      "SubscriptionId": "default",
      "ResolveLinkTos": false,
      "IgnoreDeserializationErrors": true
    }
  }
}
```

## Next steps

- [Core](/guide/modules/core): the event sourcing abstractions this package implements.
- [OpenTelemetry](/guide/modules/opentelemetry): where the tracing instrumentation is exported.
- [Health check](/guide/modules/health-check): how the `EventStore.Client` check is reported.
- [Packages](/guide/packages): the full list of Squirrel packages.
