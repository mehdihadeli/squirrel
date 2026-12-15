# Squirrel.Integration.Wolverine.InMemory

`Squirrel.Integration.Wolverine.InMemory` registers the Squirrel event bus on Wolverine without a RabbitMQ transport. Use it for local development and tests. Durability is optional and uses PostgreSQL when enabled.

Use this package when you want:

- Wolverine handlers and the Squirrel bus abstractions without running RabbitMQ.
- A drop-in replacement for `Squirrel.Integration.Wolverine` in test and development hosts.

## What gets registered

`AddWolverineInMemoryEventBus` replaces the default messaging services:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `IExternalEventBus` (`WolverineInMemoryEventBus`) | Transient | Publishes integration events through the in-memory bus. |
| `IMessagePersistenceService` (`WolverineInMemoryMessagePersistenceService`) | Scoped | Message persistence for the in-memory bus. |

It also calls `UseRuntimeCompilation()` on Wolverine. It does not register RabbitMQ, so no RabbitMQ connection string is read.

## Install

```bash
dotnet add package Squirrel.Integration.Wolverine.InMemory
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddWolverineInMemoryEventBus(
    assemblies: [typeof(OrderPlacedHandler).Assembly]);
```

Parameters:

| Parameter | Purpose |
| --- | --- |
| `assemblies` | Assemblies Wolverine scans for handlers. Defaults to the calling assembly. |
| `configureBus` | Adds `WolverineOptions` settings before durability is applied. |
| `configureOptions` | Changes `WolverineInMemoryBusOptions` after configuration binding. |
| `durabilityConnectionStringName` | Connection string name used for durability. Defaults to `wolverine` when omitted. |

## Durability

Durability is off by default. When `EnableDurability` is `true`, the package:

- Uses `DurabilityConnectionString` if set. Otherwise it reads the connection string named by `durabilityConnectionStringName`, or `wolverine` when that is omitted.
- Persists messages with `PersistMessagesWithPostgresql`.
- Calls `UseEntityFrameworkCoreTransactions` when `UseEntityFrameworkCoreTransactions` is `true` (the default).
- Calls `Policies.UseDurableLocalQueues` when `UseDurableLocalQueues` is `true` (the default).

Startup throws if durability is enabled and no connection string resolves.

```json
{
  "ConnectionStrings": {
    "wolverine": "Host=localhost;Database=messaging;Username=postgres;Password=postgres"
  },
  "WolverineInMemoryBusOptions": {
    "EnableDurability": true
  }
}
```

## Configuration

`WolverineInMemoryBusOptions` binds from the `WolverineInMemoryBusOptions` section. Each nesting level maps to `__` in environment variables, for example `WolverineInMemoryBusOptions__EnableDurability=true`.

| Property | Default | Purpose |
| --- | --- | --- |
| `EnableDurability` | `false` | Persists messages in PostgreSQL. |
| `UseDurableLocalQueues` | `true` | Makes local queues durable when durability is enabled. |
| `UseEntityFrameworkCoreTransactions` | `true` | Uses EF Core transactions when durability is enabled. |
| `DurabilityConnectionString` | none | Connection string used first when durability is enabled. |

## Next steps

- [Wolverine](/guide/modules/wolverine): the RabbitMQ-backed bus for production.
- [Packages](/guide/packages): all Squirrel packages.
