# Squirrel.Integration.Wolverine.InMemory

In-memory Wolverine event bus for local development and tests, with optional durability.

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

`AddWolverineInMemoryEventBus` takes these parameters:

| Parameter | Purpose |
| --- | --- |
| `configureBus` | Adds raw `WolverineOptions` settings. |
| `configureOptions` | Overrides `WolverineInMemoryBusOptions` after configuration binding. |
| `durabilityConnectionStringName` | Name of the connection string used for durability. Used when `EnableDurability` is `true`. |
| `assemblies` | Assemblies included in handler discovery. Defaults to the calling assembly. |

## Configuration

Bound from the `WolverineInMemoryBusOptions` section.

| Property | Default | Purpose |
| --- | --- | --- |
| `EnableDurability` | `false` | Turns on durability support. |
| `UseDurableLocalQueues` | `true` | Enables durable local queues. |
| `UseEntityFrameworkCoreTransactions` | `true` | Enables EF Core transaction support. |
| `DurabilityConnectionString` | none | Connection string used when durability is enabled. |

Each nesting level in JSON maps to `__` in environment variables, for example `WolverineInMemoryBusOptions__EnableDurability=true`.
