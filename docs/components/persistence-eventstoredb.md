# Squirrel.Persistence.EventStoreDB

EventStoreDB client, event sourcing, all-stream subscriptions, and checkpoint storage.

## Install

```bash
dotnet add package Squirrel.Persistence.EventStoreDB
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddEventStoreDb("event-store");
builder.AddEventStoreDbSubscriptionToAll();
```

| Method | Parameter | Default | Purpose |
| --- | --- | --- | --- |
| `AddEventStoreDb` | `connectionStringName` | `null` | Aspire connection string name. When blank or missing, `EventStoreDbOptions.GrpcConnectionString` is used and must not be null. |
| `AddEventStoreDbSubscriptionToAll` | `checkpointToEventStoreDb` | `true` | Stores subscription checkpoints in EventStoreDB. |

`AddEventStoreDb` registers an `EventStoreClient`, event sourcing for `EventStoreDbEventStore`, and, when `UseInternalCheckpointing` is `true`, the checkpoint repository. Call `AddEventStoreDbSubscriptionToAll` only in services that consume all stream events.

## Configuration

`EventStoreDbOptions` is bound from the `EventStoreDbOptions` section. Environment variables use `__`, for example `EventStoreDbOptions__Host`.

| Property | Default | Purpose |
| --- | --- | --- |
| `GrpcConnectionString` | none | gRPC connection string used when no named connection string is set. |
| `UseInternalCheckpointing` | `true` | Stores subscription checkpoints through the internal repository. |
| `Host` | none | EventStoreDB host name. |
| `HttpPort` | `2113` | HTTP port. |
| `TcpPort` | `1113` | TCP port. |
| `SubscriptionOptions:SubscriptionId` | `default` | Subscription identifier. |
| `SubscriptionOptions:ResolveLinkTos` | `false` | Resolves link events. |
| `SubscriptionOptions:IgnoreDeserializationErrors` | `true` | Skips events that fail to deserialize. |
| `DisableHealthChecks` | `false` | Skips the EventStoreDB health check. |
| `DisableTracing` | `false` | Skips tracing instrumentation. |

```json
{
  "EventStoreDbOptions": {
    "GrpcConnectionString": "esdb://localhost:2113?tls=false",
    "SubscriptionOptions": { "SubscriptionId": "orders" }
  }
}
```
