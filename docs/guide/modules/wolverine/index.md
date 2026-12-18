---
title: Wolverine messaging (RabbitMQ)
description: Squirrel.Integration.Wolverine connects the Squirrel event bus to Wolverine and RabbitMQ. Publishing, consuming, topology, the PostgreSQL outbox and inbox, options and usage scenarios.
---

# Wolverine messaging (RabbitMQ)

`Squirrel.Integration.Wolverine` is the production message-bus integration of Squirrel. It implements the Squirrel messaging contracts (`IExternalEventBus`, `IBusDirectPublisher`, `IMessagePersistenceService`) on top of [Wolverine](https://wolverinefx.net/) with a RabbitMQ transport, creates the RabbitMQ exchanges and queues your messages need, and can make delivery durable with a PostgreSQL-backed outbox and inbox.

## At a glance

- **Package:** `Squirrel.Integration.Wolverine`
- **Namespaces:** `Squirrel.Integration.Wolverine`, `Squirrel.Integration.Wolverine.Extensions`
- **Install:** `dotnet add package Squirrel.Integration.Wolverine`
- **Registration:** `builder.AddWolverineEventBus(...)`
- **Options:** `WolverineBusOptions` (section `WolverineBusOptions`), plus `MessagingOptions` from `Squirrel.Core`
- **Key types:** `WolverineEventBus`, `WolverineDirectPublisher`, `WolverineMessagePersistenceService`, `WolverineConsumerExecutor`, `WolverineMessageTopologyExtensions`, `RabbitMqTopologyProvisioningHostedService`
- **Infrastructure:** a RabbitMQ broker, and PostgreSQL if you enable durability
- **Related:** [Messaging in Squirrel.Core](/guide/modules/core/messaging), [Wolverine in-memory](/guide/modules/wolverine-inmemory), [Core persistence](/guide/modules/core/persistence)

## When to use it

| Situation | Use |
| --- | --- |
| Services must exchange integration events across processes | This package |
| You need guaranteed delivery (no lost events when the broker is down or the process crashes after commit) | This package with `EnableDurability` |
| Local development or tests without a broker | [Wolverine in-memory](/guide/modules/wolverine-inmemory) |
| A single process with no external consumers | `Squirrel.Core` null services (no package needed) |

## How it works

`Squirrel.Core` registers null implementations of the messaging services so a service runs without a broker. `AddWolverineEventBus` replaces them with Wolverine versions.

```mermaid
flowchart LR
    subgraph Publisher service
        H[Command handler] --> E[IExternalEventBus<br/>WolverineEventBus]
        E -->|OutboxEnabled = true| P[IMessagePersistenceService<br/>WolverineMessagePersistenceService]
        E -->|OutboxEnabled = false| D[IBusDirectPublisher<br/>WolverineDirectPublisher]
        P --> W[Wolverine IMessageBus]
        D --> W
    end
    W -->|direct exchange<br/>routing key| R[(RabbitMQ)]
    R -->|queue| L[Wolverine listener]
    subgraph Consumer service
        L --> C[Wolverine handler]
        C --> X[WolverineConsumerExecutor]
        X --> M[Mediator command or domain logic]
    end
```

The publishing steps:

1. Your code calls `IExternalEventBus.PublishAsync(message)`.
2. `WolverineEventBus` builds a `MessageEnvelope` with the correlation id from `IMessageMetadataAccessor`, the message name in snake case, the exchange name (snake case plus the primary exchange postfix) and the queue name.
3. If `MessagingOptions.OutboxEnabled` is `true` (the default), the envelope goes to `IMessagePersistenceService.AddPublishMessageAsync`. Otherwise it goes straight to `IBusDirectPublisher`.
4. Both paths call Wolverine, which publishes to RabbitMQ using the envelope metadata as headers (`message-id`, `correlation-id`, `causation-id`, `type`, `name`, `created` and your custom headers).

> [!NOTE]
> "Outbox" has two layers here. `MessagingOptions.OutboxEnabled` chooses the persistence service path. A real durable outbox, where the message is stored in PostgreSQL in the same transaction as your data, additionally needs `WolverineBusOptions.EnableDurability`. Without durability, `WolverineMessagePersistenceService` still publishes through Wolverine, but nothing is stored in a database table first.

## Install and register

```bash
dotnet add package Squirrel.Integration.Wolverine
```

```csharp
using Squirrel.Integration.Wolverine;
using Squirrel.Integration.Wolverine.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();

builder.AddWolverineEventBus(
    assemblies: [typeof(OrderPlacedHandler).Assembly],
    durabilityConnectionStringName: "messaging",
    configureMessagesTopologies: options =>
    {
        options.PublishToPrimaryExchange<OrderPlacedIntegrationEvent>();
        options.ListenToPrimaryExchange<PaymentCompletedIntegrationEvent>(queueName: "orders-payment-completed");
    });
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `configureMessagesTopologies` | `Action<WolverineOptions>?` | Runs after RabbitMQ is configured. Add `PublishToPrimaryExchange` and `ListenToPrimaryExchange` calls here. |
| `configureBusRegistration` | `Action<WolverineOptions>?` | Runs before durability and RabbitMQ are applied. Use for serializers, policies and error handling. |
| `configureWolverineBusOptions` | `Action<WolverineBusOptions>?` | Changes options after configuration binding. |
| `durabilityConnectionStringName` | `string?` | Connection string name for the PostgreSQL message store. Required when `EnableDurability` is `true`. |
| `assemblies` | `Assembly[]?` | Assemblies scanned for Wolverine handlers. Defaults to the calling assembly. |

### What registration does

| Step | Effect |
| --- | --- |
| Options | Registers `WolverineBusOptions` with validation and binds it. |
| RabbitMQ connection | Reads `ConnectionStrings:rabbitmq` (set by Aspire), then `WolverineBusOptions:RabbitMQConnectionString`. Throws `InvalidOperationException` if neither exists. |
| Host timeouts | `StartupTimeout` and `ShutdownTimeout` set to 60 seconds. |
| Hosted service | Adds `RabbitMqTopologyProvisioningHostedService`, which declares exchanges and queues before Wolverine starts listening. |
| Service replacement | `IExternalEventBus` becomes `WolverineEventBus` (transient), `IBusDirectPublisher` becomes `WolverineDirectPublisher` (transient), `IMessagePersistenceService` becomes `WolverineMessagePersistenceService` (scoped). |
| Tracing | Adds the `RabbitMQ.Client.*` activity source to OpenTelemetry unless `DisableTracing` is `true`. |
| Wolverine | Registers Wolverine with handler discovery for the given assemblies, runtime code generation (`UseRuntimeCompilation`), `ServiceLocationPolicy.AllowedButWarn`, durability and the RabbitMQ transport. |

> [!IMPORTANT]
> Call `builder.AddCoreServices()` first. `AddWolverineEventBus` replaces the registrations that `AddCoreServices` adds, and `WolverineEventBus` depends on `IMessageMetadataAccessor` and `MessagingOptions` from Core.

## Messages

Messages implement the `IMessage` marker from `Squirrel.Abstractions`. Two markers refine it:

- `IIntegrationEvent` for events that cross service boundaries. Derive from `IntegrationEvent` in `Squirrel.Core.Messages`.
- `IAsyncCommand` for commands handled asynchronously.

```csharp
using Squirrel.Core.Messages;

namespace Orders.Contracts;

public record OrderPlacedIntegrationEvent(Guid OrderId, Guid CustomerId, decimal Total) : IntegrationEvent;
```

Put contract records in a small shared assembly that both the publisher and the consumers reference.

### Naming conventions

Names are derived from the type name with Humanizer's `Underscore()`.

| Concept | Rule | Example for `OrderPlacedIntegrationEvent` |
| --- | --- | --- |
| Message name and routing key | snake case of the type name | `order_placed_integration_event` |
| Exchange name | message name plus `MessagingConstants.PrimaryExchangePostfix` | `order_placed_integration_event` plus the postfix |
| Default queue | message name | `order_placed_integration_event` |

Publisher and consumer both compute the names from the same type name, so they agree as long as the class name is the same on both sides. Renaming the class changes the routing key.

## Publishing

Inject `IExternalEventBus` where the event is raised. Handlers that raise domain events usually publish integration events from a domain-event handler. See [Events](/guide/modules/core/events).

```csharp
public sealed class PlaceOrderHandler(IOrderRepository orders, IExternalEventBus eventBus)
    : ICommandHandler<PlaceOrder, Guid>
{
    public async ValueTask<Guid> Handle(PlaceOrder command, CancellationToken ct)
    {
        var order = Order.Place(command.CustomerId, command.Lines);
        await orders.AddAsync(order, ct);

        await eventBus.PublishAsync(new OrderPlacedIntegrationEvent(order.Id, order.CustomerId, order.Total), ct);
        return order.Id;
    }
}
```

Overloads of `PublishAsync`:

| Overload | Use |
| --- | --- |
| `PublishAsync(message)` | Default. Envelope built for you, default exchange and queue names. |
| `PublishAsync(message, exchangeOrTopic, queue)` | Override the destination. |
| `PublishAsync(envelope)` and `PublishAsync(envelope, exchangeOrTopic, queue)` | You built the envelope yourself, for example to set a causation id or extra headers. |

With a custom destination, the direct path sends to a routing endpoint (`RabbitMqEndpointUri.Routing(exchange, queue ?? routingKey)`). Without a custom destination, it uses Wolverine's `PublishAsync`, and the routing comes from the topology you configured with `PublishToPrimaryExchange`.

> [!WARNING]
> `WolverineEventBus` and `WolverineMessagePersistenceService` compute endpoints from headers. When `ConfigureConsumeTopology` is `false` (default), the endpoint is `Routing(exchange, queue-or-routing-key)`. When it is `true` and no queue is given, the endpoint is the bare exchange. Keep the default unless the broker topology is managed elsewhere and you want routing to use the exchange only.

## Topology

Topology is the set of exchanges, queues and bindings. The package gives you two helpers, used inside `configureMessagesTopologies`.

### `PublishToPrimaryExchange<TMessage>()`

Declares a durable direct exchange named after the message and routes `TMessage` to it with the message name as the routing key.

### `ListenToPrimaryExchange<TMessage>(queueName)`

Declares a durable queue, binds it to the message exchange with the message name as the routing key, starts a Wolverine listener on that queue and turns on the durable inbox for it. When `queueName` is omitted the queue is named after the message.

```mermaid
flowchart LR
    P[Publisher] -->|routing key: message name| X{{Direct exchange<br/>message + postfix}}
    X -->|binding| Q1[(queue: billing-order-placed)]
    X -->|binding| Q2[(queue: shipping-order-placed)]
    Q1 --> B[Billing service]
    Q2 --> S[Shipping service]
```

One exchange per message type with one queue per consuming service gives you fan-out: every service that listens with its own queue name gets its own copy.

> [!IMPORTANT]
> Use a unique queue name per consuming service. Two services listening on the same queue compete for messages, so each message reaches only one of them.

### Provisioning at startup

Calls to the two helpers also record the topology in a process-wide list. `RabbitMqTopologyProvisioningHostedService` reads that list at startup and declares the exchanges, queues and bindings directly with the RabbitMQ client before Wolverine begins listening, so a queue exists before the listener attaches. It logs what it declares and logs a warning when no topology was registered. A failed declaration is logged and rethrown, so the host fails to start.

> [!NOTE]
> The topology list is static. Two hosts in one process (for example, several `WebApplicationFactory` instances in a test run) share it, and each host provisions the union of all registered topologies.

## Consuming

Wolverine discovers handler classes in the assemblies you pass. A handler is a class with a `Handle` method whose first parameter is the message. Other parameters (services, `Envelope`, `CancellationToken`) are injected by Wolverine.

`WolverineConsumerExecutor.ExecuteAsync` prepares the Squirrel context for the message before your dispatch code runs. It initializes `HeaderPropagationValues`, copies the transport correlation id and message id into it (so `IMessageMetadataAccessor` returns the same correlation id as the publisher), builds a `MessageEnvelope` from the transport headers and calls your dispatch delegate.

```csharp
using Microsoft.AspNetCore.HeaderPropagation;
using Squirrel.Abstractions.Commands;
using Squirrel.Integration.Wolverine;
using Wolverine;

namespace Billing.Application;

public class OrderPlacedHandler
{
    public Task Handle(
        OrderPlacedIntegrationEvent message,
        Envelope envelope,
        HeaderPropagationValues headerPropagation,
        IAsyncCommandBus commandBus,
        CancellationToken ct
    ) =>
        WolverineConsumerExecutor.ExecuteAsync(
            message,
            envelope,
            headerPropagation,
            dispatch: m => commandBus.SendAsync(new CreateInvoice(m.OrderId, m.Total), ct),
            cancellationToken: ct
        );
}
```

Why use the executor: without it, the consumer scope has no correlation id, so any message published while handling gets a new correlation id and the trace chain is broken.

> [!NOTE]
> `ExecuteAsync` builds the `IMessageEnvelopeBase` but calls `dispatch(message)` with the payload, not the envelope. The built envelope is not passed on, so a handler that needs the metadata should take `Envelope` itself.

## Durability: outbox and inbox

Durability stores messages in PostgreSQL through Wolverine's message store.

| Concept | Meaning |
| --- | --- |
| Outbox | Outgoing messages are stored in the same database transaction as your data and sent after commit. A crash between commit and send does not lose the message. |
| Inbox | Incoming messages are stored before handling, and duplicates are discarded. A handler failure does not lose the message. |

```json
{
  "ConnectionStrings": {
    "rabbitmq": "amqp://guest:guest@localhost:5672",
    "messaging": "Host=localhost;Database=messaging;Username=postgres;Password=postgres"
  },
  "WolverineBusOptions": {
    "EnableDurability": true
  }
}
```

```bash
ConnectionStrings__rabbitmq=amqp://guest:guest@localhost:5672
ConnectionStrings__messaging="Host=localhost;Database=messaging;Username=postgres;Password=postgres"
WolverineBusOptions__EnableDurability=true
```

When `EnableDurability` is `true`:

- `PersistMessagesWithPostgresql(connectionString)` stores envelopes in the database named by `durabilityConnectionStringName`.
- `UseEntityFrameworkCoreTransactions()` is called when `UseEntityFrameworkCoreTransactions` is `true` (default).
- `Policies.UseDurableLocalQueues()` is called when `UseDurableLocalQueues` is `true` (default).
- Startup throws an `InvalidOperationException` when the named connection string is missing or empty.

`WolverineMessagePersistenceService` tries to enroll the current `DbContext` in Wolverine's outbox (`IDbContextOutbox.Enroll`) before publishing, so the message commits with your entity changes. The enrollment only happens when `IDbContextOutbox` can be resolved and the registered `IDbFacadeResolver` is a `DbContext`; otherwise it is skipped silently. Verify in your host that outgoing messages really appear in the Wolverine envelope tables inside the same transaction before relying on transactional delivery.

> [!WARNING]
> `AddReceivedMessageAsync` in `WolverineMessagePersistenceService` calls the dispatch delegate directly and stores nothing. Inbox behavior comes from Wolverine's durable inbox on the listener (`UseDurableInbox`, applied by `ListenToPrimaryExchange`), not from Squirrel's `MessagingOptions.InboxEnabled`, which no code reads.

## Internal commands and domain notifications

`IMessagePersistenceService` also handles two non-broker kinds of messages. `AddInternalMessageAsync` and `AddNotificationAsync` enroll the `DbContext` the same way and then call Wolverine's `bus.SendAsync`, which runs the handler through a local queue (durable when `UseDurableLocalQueues` and durability are on). This gives domain notification events and scheduled internal commands the same crash safety as broker messages. See [Events](/guide/modules/core/events).

## Configuration

### `WolverineBusOptions`

Section name: `WolverineBusOptions`. Environment variable form: `WolverineBusOptions__{Property}`.

| Property | Default | Used | Purpose |
| --- | --- | --- | --- |
| `RabbitMQConnectionString` | none | Yes | Fallback connection string when `ConnectionStrings:rabbitmq` is not set. |
| `ConfigureConsumeTopology` | `false` | Yes | When `true` and no queue is given, publish endpoints use the bare exchange. |
| `DisableTracing` | `false` | Yes | Skips adding the `RabbitMQ.Client.*` tracing source. |
| `EnableDurability` | `false` | Yes | Stores messages in PostgreSQL. |
| `UseDurableLocalQueues` | `true` | Yes | Durable local queues, when durability is on. |
| `UseEntityFrameworkCoreTransactions` | `true` | Yes | EF Core transactional outbox integration, when durability is on. |
| `AutoConfigEndpoints` | `false` | No | Declared, not read by any code in this repository. |
| `AutoConfigMessagesTopology` | `true` | No | Declared, not read by any code in this repository. |
| `DisableHealthChecks` | `false` | No | Declared, not read by any code in this repository. |
| `AutoProvisionPersistence` | `true` | No | Declared, not read by any code in this repository. |

> [!NOTE]
> Four options are declared but unused. Setting them has no effect. Topology is created only through the helpers or your own `configureMessagesTopologies` code.

### `MessagingOptions` (from Core)

| Property | Default | Effect |
| --- | --- | --- |
| `OutboxEnabled` | `true` | `true`: publish through `IMessagePersistenceService`. `false`: publish through `IBusDirectPublisher`. |
| `InboxEnabled` | `true` | Not read by any code. |

### Connection string precedence

| Order | Source | Key |
| --- | --- | --- |
| 1 | Aspire-injected | `ConnectionStrings:rabbitmq` (env `ConnectionStrings__rabbitmq`) |
| 2 | Options | `WolverineBusOptions:RabbitMQConnectionString` |

## Serialization

`AddWolverineEventBus` does not replace Wolverine's serializer. To use Newtonsoft.Json, configure it in `configureBusRegistration`. `Squirrel.Core` includes `NewtonsoftMessageSerializer` for that. See [Serialization](/guide/modules/serialization).

## Observability

With `DisableTracing` left at `false`, the RabbitMQ client activity source is exported by your OpenTelemetry configuration. Correlation ids travel as message headers, so a trace that starts at an HTTP request can be followed through publisher and consumer when the consumer uses `WolverineConsumerExecutor`. See [OpenTelemetry](/guide/modules/opentelemetry).

## Usage scenarios

### 1. Two services exchanging an integration event

Orders publishes, Billing consumes.

Orders:

```csharp
builder.AddCoreServices();
builder.AddWolverineEventBus(
    assemblies: [typeof(Program).Assembly],
    configureMessagesTopologies: o => o.PublishToPrimaryExchange<OrderPlacedIntegrationEvent>());
```

Billing:

```csharp
builder.AddCoreServices();
builder.AddWolverineEventBus(
    assemblies: [typeof(Program).Assembly],
    configureMessagesTopologies: o =>
        o.ListenToPrimaryExchange<OrderPlacedIntegrationEvent>(queueName: "billing-order-placed"));
```

```bash
# both services
ConnectionStrings__rabbitmq=amqp://guest:guest@rabbitmq:5672
```

Why this configuration: no durability, so no PostgreSQL is needed. Acceptable when losing an event on a crash is tolerable, or when the producer can retry from its own state.

### 2. Reliable delivery with the PostgreSQL outbox and inbox

```json
{
  "WolverineBusOptions": { "EnableDurability": true },
  "MessagingOptions": { "OutboxEnabled": true }
}
```

```csharp
builder.AddWolverineEventBus(
    assemblies: [typeof(Program).Assembly],
    durabilityConnectionStringName: "messaging",
    configureMessagesTopologies: o =>
    {
        o.PublishToPrimaryExchange<OrderPlacedIntegrationEvent>();
        o.ListenToPrimaryExchange<PaymentCompletedIntegrationEvent>(queueName: "orders-payment-completed");
    });
```

Why this configuration: events are stored before they are sent and incoming messages are stored before they are handled, so broker outages and process crashes do not lose messages. Make consumers idempotent anyway: delivery is at least once.

### 3. Fan-out to several consumers

Each consumer picks a unique queue name for the same message type:

```csharp
// Billing
o.ListenToPrimaryExchange<OrderPlacedIntegrationEvent>(queueName: "billing-order-placed");
// Shipping
o.ListenToPrimaryExchange<OrderPlacedIntegrationEvent>(queueName: "shipping-order-placed");
// Analytics
o.ListenToPrimaryExchange<OrderPlacedIntegrationEvent>(queueName: "analytics-order-placed");
```

Why this configuration: the direct exchange delivers a copy to every bound queue. Adding a consumer does not change the publisher.

### 4. Competing consumers for throughput

Run several instances of the same service with the same queue name (the default `ListenToPrimaryExchange<T>()` queue is the message name). RabbitMQ distributes messages across the instances.

Why this configuration: scale out a slow consumer without code changes. Handlers must tolerate out-of-order processing between instances.

### 5. Publish directly, without an outbox

```json
{ "MessagingOptions": { "OutboxEnabled": false } }
```

Why this configuration: lower latency and no database dependency for fire-and-forget notifications. The publish happens immediately through `IBusDirectPublisher`, so a failure at that point surfaces in the caller and no retry is stored.

### 6. Custom destination for one message

```csharp
await eventBus.PublishAsync(
    new OrderPlacedIntegrationEvent(order.Id, order.CustomerId, order.Total),
    exchangeOrTopic: "partner_orders_exchange",
    queue: "partner-orders",
    cancellationToken: ct);
```

Why this configuration: sends one message to a non-default exchange and queue (for example an exchange owned by another team). You are responsible for the exchange and queue existing.

### 7. Aspire app host

With Aspire, add a RabbitMQ resource named `rabbitmq` and reference it from the service. Aspire injects `ConnectionStrings__rabbitmq`, which `AddWolverineEventBus` reads first. See [Aspire integrations](/guide/modules/aspire-integrations).

### 8. Local development and tests without RabbitMQ

Switch the registration to [Wolverine in-memory](/guide/modules/wolverine-inmemory). Handlers and publishing code stay the same.

```csharp
if (builder.Environment.IsDevelopment())
    builder.AddWolverineInMemoryEventBus(assemblies: [typeof(Program).Assembly]);
else
    builder.AddWolverineEventBus(assemblies: [typeof(Program).Assembly]);
```

## Testing

- Unit-test handlers by calling them with plain messages and a fake `Envelope`. Keep business logic out of the Wolverine handler and in a command handler, so the Wolverine class stays a thin adapter.
- Integration-test with the in-memory package, which needs no broker.
- For broker-level tests, start RabbitMQ and PostgreSQL in containers (Testcontainers) and set `ConnectionStrings__rabbitmq` and `WolverineBusOptions__EnableDurability`.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `Connection string 'rabbitmq' or WolverineBusOptions.RabbitMQConnectionString not found` | Neither `ConnectionStrings:rabbitmq` nor `WolverineBusOptions:RabbitMQConnectionString` is set. |
| `Connection string '...' is required when Wolverine durability is enabled` | `EnableDurability` is `true` but `durabilityConnectionStringName` is missing or the connection string is empty. |
| Handler never runs | The assembly with the handler was not passed in `assemblies`, or no `ListenToPrimaryExchange` was registered for the message. |
| Message published but nothing arrives | No `PublishToPrimaryExchange`, a queue not bound to the exchange, or the routing key (message name) differs between services because the type name differs. |
| Two services each get only some messages | They share a queue name. Use a unique queue per service. |
| Consumer logs a new correlation id for every message | The handler does not use `WolverineConsumerExecutor`, so the correlation id from the transport is not copied. |
| Startup takes long then fails | RabbitMQ is not reachable. Provisioning runs at startup and rethrows on failure. |
| Setting an option has no effect | `AutoConfigEndpoints`, `AutoConfigMessagesTopology`, `DisableHealthChecks`, `AutoProvisionPersistence` and `InboxEnabled` are not read. |

## Next steps

- [Wolverine in-memory](/guide/modules/wolverine-inmemory) for tests and local development.
- [Messaging](/guide/modules/core/messaging) for envelopes, headers and `MessagingOptions`.
- [Events](/guide/modules/core/events) for domain events, notifications and integration events.
- [Core persistence](/guide/modules/core/persistence) for the transaction and outbox flow in the data layer.
- [Aspire integrations](/guide/modules/aspire-integrations) for running RabbitMQ and PostgreSQL locally.
