# Squirrel.Integration.Wolverine

`Squirrel.Integration.Wolverine` connects Squirrel's event bus abstractions (`IExternalEventBus`, `IBusDirectPublisher`, `IMessagePersistenceService`) to [Wolverine](https://wolverinefx.net/) with a RabbitMQ transport. It discovers handlers, provisions RabbitMQ topology, and can persist messages in PostgreSQL.

Use this package when you want:

- Integration events published to RabbitMQ and handled by Wolverine handlers.
- Durable inbox and outbox behavior backed by PostgreSQL.
- Topology helpers that create a direct exchange and queue per message type.

## What gets registered

`AddWolverineEventBus` replaces the default messaging services and starts the bus:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `IExternalEventBus` (`WolverineEventBus`) | Transient | Publishes integration events through Wolverine. |
| `IBusDirectPublisher` (`WolverineDirectPublisher`) | Transient | Sends messages directly to a bus endpoint. |
| `IMessagePersistenceService` (`WolverineMessagePersistenceService`) | Scoped | Persists message records through Wolverine. |
| `RabbitMqTopologyProvisioningHostedService` | Hosted service | Declares RabbitMQ topology at startup. |

The method also sets the host startup and shutdown timeouts to 60 seconds, and calls `UseRuntimeCompilation()` on Wolverine.

## Install

```bash
dotnet add package Squirrel.Integration.Wolverine
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddWolverineEventBus(
    assemblies: [typeof(OrderPlacedHandler).Assembly],
    durabilityConnectionStringName: "messaging");
```

Parameters:

| Parameter | Purpose |
| --- | --- |
| `assemblies` | Assemblies Wolverine scans for handlers. Defaults to the calling assembly. |
| `configureWolverineBusOptions` | Changes `WolverineBusOptions` after configuration binding. |
| `configureBusRegistration` | Adds `WolverineOptions` settings before durability and RabbitMQ are applied. |
| `configureMessagesTopologies` | Adds publish and listen routes after the RabbitMQ transport is configured. |
| `durabilityConnectionStringName` | Name of the PostgreSQL connection string for durability. Required when `EnableDurability` is `true`. |

## Messages

Squirrel messages implement the `IMessage` marker from `Squirrel.Abstractions`. Two markers extend it:

- `IIntegrationEvent` for events published across services.
- `IAsyncCommand` for commands handled asynchronously.

```csharp
public sealed record OrderPlaced(Guid OrderId, DateTimeOffset PlacedAt) : IIntegrationEvent;

public sealed record PlaceOrder(Guid OrderId) : IAsyncCommand;
```

Wolverine discovers handlers only in the assemblies you pass to `AddWolverineEventBus`.

## Topology

Use the topology helpers inside `configureMessagesTopologies`. The exchange and routing key come from the message type name in snake case, and the exchange name adds the Squirrel primary exchange postfix.

```csharp
builder.AddWolverineEventBus(
    assemblies: [typeof(OrderPlacedHandler).Assembly],
    durabilityConnectionStringName: "messaging",
    configureMessagesTopologies: options =>
    {
        options.PublishToPrimaryExchange<OrderPlaced>();
        options.ListenToPrimaryExchange<OrderPlaced>(queueName: "billing-order-placed");
    });
```

- `PublishToPrimaryExchange<TMessage>` declares a durable direct exchange and routes the message to it.
- `ListenToPrimaryExchange<TMessage>` declares a durable queue, binds it to the exchange with the message routing key, listens to the queue, and enables the durable inbox. When `queueName` is omitted, the queue takes the message name.

## Durability

Durability is off by default. Enable it with `EnableDurability` and pass the connection string name:

```json
{
  "ConnectionStrings": {
    "messaging": "Host=localhost;Database=messaging;Username=postgres;Password=postgres"
  },
  "WolverineBusOptions": {
    "EnableDurability": true
  }
}
```

When `EnableDurability` is `true`, the package:

- Persists messages with `PersistMessagesWithPostgresql` using the named connection string.
- Calls `UseEntityFrameworkCoreTransactions` when `UseEntityFrameworkCoreTransactions` is `true` (the default).
- Calls `Policies.UseDurableLocalQueues` when `UseDurableLocalQueues` is `true` (the default).

Startup throws if durability is enabled and the named connection string is missing.

## Tracing

When `DisableTracing` is `false` (the default), the package adds the `RabbitMQ.Client.*` source to OpenTelemetry tracing. Set `DisableTracing` to `true` to skip it.

## Serialization

Squirrel does not replace Wolverine's serializer in `AddWolverineEventBus`. To use Newtonsoft.Json for message payloads, configure it through `configureBusRegistration`. `Squirrel.Core` ships `NewtonsoftMessageSerializer` for that purpose.

## Configuration

`WolverineBusOptions` binds from the `WolverineBusOptions` section. Each property has an environment variable equivalent, with `__` between levels, for example `WolverineBusOptions__EnableDurability`.

| Property | Default | Purpose |
| --- | --- | --- |
| `RabbitMQConnectionString` | none | RabbitMQ connection used when `ConnectionStrings:rabbitmq` is not set. |
| `ConfigureConsumeTopology` | `false` | When `true`, publish endpoint addresses include the consume queue. |
| `DisableTracing` | `false` | Skips the `RabbitMQ.Client.*` tracing source. |
| `EnableDurability` | `false` | Persists messages in PostgreSQL. |
| `UseDurableLocalQueues` | `true` | Makes local queues durable when durability is enabled. |
| `UseEntityFrameworkCoreTransactions` | `true` | Uses EF Core transactions when durability is enabled. |

The RabbitMQ connection string is read in this order: the Aspire-injected `ConnectionStrings:rabbitmq`, then `WolverineBusOptions:RabbitMQConnectionString`. Startup throws if neither is set.

## Next steps

- [Wolverine in-memory](/guide/modules/wolverine-inmemory): the same bus without RabbitMQ, for tests and local development.
- [Packages](/guide/packages): all Squirrel packages.
