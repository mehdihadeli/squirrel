# Squirrel.Integration.Wolverine

Wolverine and RabbitMQ integration for commands, events, message persistence, and durable messaging.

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

`AddWolverineEventBus` takes these parameters:

| Parameter | Purpose |
| --- | --- |
| `assemblies` | Assemblies included in Wolverine handler discovery. Defaults to the calling assembly. |
| `configureWolverineBusOptions` | Overrides `WolverineBusOptions` after configuration binding. |
| `configureBusRegistration` | Adds raw `WolverineOptions` settings before RabbitMQ and durability are applied. |
| `configureMessagesTopologies` | Adds message topology (publish and listen routes) after the RabbitMQ transport is configured. |
| `durabilityConnectionStringName` | Name of the connection string used for Wolverine durability (PostgreSQL). Required when `EnableDurability` is `true`. |

The package discovers handlers from the supplied assemblies, configures RabbitMQ, provisions message topology, and connects Squirrel event-bus abstractions to Wolverine.

## Messages

Squirrel messages implement the `IMessage` marker interface from `Squirrel.Abstractions`. Two specialised markers build on it:

- `IIntegrationEvent` for events published across services.
- `IAsyncCommand` for commands handled asynchronously.

```csharp
public sealed record OrderPlaced(Guid OrderId, DateTimeOffset PlacedAt) : IIntegrationEvent;

public sealed record PlaceOrder(Guid OrderId) : IAsyncCommand;
```

Wolverine finds handlers in the assemblies passed to `AddWolverineEventBus`. Message types do not need a Wolverine attribute.

### Publish and listen on the primary exchange

Use the topology helpers when you need a direct exchange per message type. The exchange and routing key are derived from the message type name.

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

- `PublishToPrimaryExchange<TMessage>` declares a durable direct exchange and routes messages to it.
- `ListenToPrimaryExchange<TMessage>` declares a durable queue, binds it to the exchange, listens to it, and enables the durable inbox.

## Serialization

The package does not replace Wolverine's serializer. Messages use the Wolverine default, System.Text.Json, unless you configure another serializer in `configureBusRegistration`.

`Squirrel.Core` also ships `NewtonsoftMessageSerializer` for `IMessage` payloads. Use it in code paths outside Wolverine transport, or wire it through your own Wolverine configuration if Newtonsoft payloads are required.

## Validation

The Wolverine integration does not register Wolverine's DataAnnotations validation middleware. Request validation in Squirrel uses FluentValidation through `Squirrel.Validation`:

- `RequestValidationBehavior` runs FluentValidation validators for requests.
- `ValidationResultModel` carries the validation failures.

Keep validators next to the command or query they validate.

## Durability

Durability is off by default. Set `EnableDurability` to persist messages in PostgreSQL:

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

When durability is enabled, the durability connection string must be passed as `durabilityConnectionStringName`, otherwise startup throws.

- `UseDurableLocalQueues` (default `true`) makes local queues durable.
- `UseEntityFrameworkCoreTransactions` (default `true`) enables EF Core transactions for Wolverine durability.

## Configuration

`WolverineBusOptions` is bound from the `WolverineBusOptions` configuration section. Every property has an equivalent environment variable using `__` between levels, for example `WolverineBusOptions__RabbitMQConnectionString`.

| Property | Default | Purpose |
| --- | --- | --- |
| `RabbitMQConnectionString` | none | RabbitMQ connection used when `ConnectionStrings:rabbitmq` is not set. |
| `ConfigureConsumeTopology` | `false` | When `true`, publish endpoint addresses include the consume queue topology. |
| `DisableTracing` | `false` | Skips adding the `RabbitMQ.Client.*` OpenTelemetry tracing source. |
| `EnableDurability` | `false` | Persists messages in PostgreSQL. |
| `UseDurableLocalQueues` | `true` | Uses durable local queues. |
| `UseEntityFrameworkCoreTransactions` | `true` | Uses EF Core transactions with durability. |

The RabbitMQ connection is read in this order: the Aspire-injected `ConnectionStrings:rabbitmq`, then `WolverineBusOptions:RabbitMQConnectionString`. Startup throws if neither is set.
