---
title: Wolverine in-memory messaging
description: Squirrel.Integration.Wolverine.InMemory runs the Squirrel event bus on Wolverine without RabbitMQ, for local development, tests and single-process hosts, with optional PostgreSQL durability.
---

# Wolverine in-memory messaging

`Squirrel.Integration.Wolverine.InMemory` registers the Squirrel event bus on Wolverine with no external broker. Published messages are dispatched to Wolverine handlers inside the same process. It is the counterpart of [Wolverine messaging (RabbitMQ)](/guide/modules/wolverine) and uses the same message types and handlers, so you can switch between them by changing one registration call.

## At a glance

- **Package:** `Squirrel.Integration.Wolverine.InMemory`
- **Namespaces:** `Squirrel.Integration.Wolverine.InMemory`, `Squirrel.Integration.Wolverine.InMemory.Extensions`
- **Install:** `dotnet add package Squirrel.Integration.Wolverine.InMemory`
- **Registration:** `builder.AddWolverineInMemoryEventBus(...)`
- **Options:** `WolverineInMemoryBusOptions` (section `WolverineInMemoryBusOptions`), plus `MessagingOptions` from `Squirrel.Core`
- **Key types:** `WolverineInMemoryEventBus`, `WolverineInMemoryMessagePersistenceService`, `WolverineInMemoryDeliveryOptionsFactory` (internal)
- **Infrastructure:** none by default; PostgreSQL if you enable durability

## When to use it

| Situation | Use |
| --- | --- |
| Local development without Docker | This package |
| Integration tests that exercise handlers end to end | This package |
| A single deployable process whose modules talk to each other through messages (modular monolith) | This package, optionally with durability |
| Several services on different processes | [Wolverine with RabbitMQ](/guide/modules/wolverine) |

## How it works

```mermaid
flowchart LR
    H[Command handler] --> E[IExternalEventBus<br/>WolverineInMemoryEventBus]
    E -->|OutboxEnabled = true| P[IMessagePersistenceService<br/>WolverineInMemoryMessagePersistenceService]
    E -->|OutboxEnabled = false| B[Wolverine IMessageBus]
    P --> B
    B -->|local queue| C[Wolverine handlers<br/>in the same process]
```

`WolverineInMemoryEventBus` builds an envelope (correlation id from `IMessageMetadataAccessor`, message name in snake case, queue set to the name), then either hands it to `IMessagePersistenceService` or publishes it to Wolverine immediately, depending on `MessagingOptions.OutboxEnabled`. Both paths call `IMessageBus.PublishAsync` with delivery options that carry the envelope metadata as headers. Wolverine routes the message to every handler registered for the type, through local queues.

### Differences from the RabbitMQ package

| Aspect | In-memory | RabbitMQ package |
| --- | --- | --- |
| Transport | Wolverine local queues | RabbitMQ |
| `IBusDirectPublisher` | Not replaced; remains the Core null implementation | `WolverineDirectPublisher` |
| `exchangeOrTopic` and `queue` arguments of `PublishAsync` | Ignored | Used to route |
| Topology helpers (`PublishToPrimaryExchange`, `ListenToPrimaryExchange`) | Not needed and not applicable | Required to create exchanges and queues |
| Provisioning hosted service | None | `RabbitMqTopologyProvisioningHostedService` |
| Tracing source | Not added | Adds `RabbitMQ.Client.*` |
| Host timeouts | Unchanged | 60 seconds |
| Cross-process delivery | No | Yes |

> [!IMPORTANT]
> Messages never leave the process. A handler in another service will not receive them. Use this package only where the publisher and all consumers run in the same host, or in tests.

## Install and register

```bash
dotnet add package Squirrel.Integration.Wolverine.InMemory
```

```csharp
using Squirrel.Integration.Wolverine.InMemory.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();

builder.AddWolverineInMemoryEventBus(
    assemblies: [typeof(OrderPlacedHandler).Assembly]);
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `configureBus` | `Action<WolverineOptions>?` | Runs after handler discovery and before durability is applied. |
| `configureOptions` | `Action<WolverineInMemoryBusOptions>?` | Changes options after configuration binding. |
| `durabilityConnectionStringName` | `string?` | Connection string name used for durability. Falls back to `wolverine` when omitted. |
| `assemblies` | `Assembly[]?` | Assemblies scanned for Wolverine handlers. Defaults to the calling assembly. |

### What registration does

| Step | Effect |
| --- | --- |
| Options | Registers `WolverineInMemoryBusOptions` with validation and binds it. |
| Service replacement | `IExternalEventBus` becomes `WolverineInMemoryEventBus` (transient); `IMessagePersistenceService` becomes `WolverineInMemoryMessagePersistenceService` (scoped). |
| Wolverine | Registers Wolverine with discovery for the given assemblies and `UseRuntimeCompilation()`. |
| Durability | Only when `EnableDurability` is `true`; see below. |

> [!NOTE]
> Unlike the RabbitMQ package, this registration does not set `ServiceLocationPolicy`. Wolverine's default applies.

## Writing handlers

Handlers are ordinary Wolverine handlers, identical to those used with RabbitMQ.

```csharp
public class OrderPlacedHandler
{
    public Task Handle(OrderPlacedIntegrationEvent message, IAsyncCommandBus commandBus, CancellationToken ct) =>
        commandBus.SendAsync(new CreateInvoice(message.OrderId, message.Total), ct);
}
```

`WolverineConsumerExecutor` from the RabbitMQ package is not required here. If you use it to copy the correlation id into `HeaderPropagationValues`, reference `Squirrel.Integration.Wolverine`.

## Durability

Durability is off by default. With it on, Wolverine stores messages in PostgreSQL, so queued local messages survive a restart.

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

```bash
WolverineInMemoryBusOptions__EnableDurability=true
WolverineInMemoryBusOptions__DurabilityConnectionString="Host=localhost;Database=messaging;Username=postgres;Password=postgres"
```

When `EnableDurability` is `true`:

1. The connection string is `DurabilityConnectionString` if set, otherwise `ConnectionStrings:{durabilityConnectionStringName}`, otherwise `ConnectionStrings:wolverine`.
2. If none resolves, startup throws `InvalidOperationException`.
3. `PersistMessagesWithPostgresql(connectionString)` is applied.
4. `UseEntityFrameworkCoreTransactions()` is applied when `UseEntityFrameworkCoreTransactions` is `true` (default).
5. `Policies.UseDurableLocalQueues()` is applied when `UseDurableLocalQueues` is `true` (default).

> [!WARNING]
> `WolverineInMemoryMessagePersistenceService` publishes immediately. Unlike the RabbitMQ package's `WolverineMessagePersistenceService`, it does not try to enroll the current `DbContext` in Wolverine's outbox. Durable local queues protect messages after Wolverine accepts them, but a message is not committed atomically with your entity changes by Squirrel code. If you need transactional outbox behavior, use the RabbitMQ package, or configure the EF Core outbox in your own Wolverine handlers.

## Configuration

`WolverineInMemoryBusOptions` binds from the `WolverineInMemoryBusOptions` section. Environment variable form: `WolverineInMemoryBusOptions__{Property}`.

| Property | Default | Purpose |
| --- | --- | --- |
| `EnableDurability` | `false` | Store messages in PostgreSQL. |
| `UseDurableLocalQueues` | `true` | Make local queues durable. Applied only when durability is on. |
| `UseEntityFrameworkCoreTransactions` | `true` | Enable Wolverine EF Core transactions. Applied only when durability is on. |
| `DurabilityConnectionString` | none | Connection string used before `ConnectionStrings:*`. |

`MessagingOptions__OutboxEnabled` (default `true`) selects between publishing through the persistence service and publishing straight to the bus. For the in-memory package both end in `IMessageBus.PublishAsync`, so the difference is small.

## Usage scenarios

### 1. Developer machine without a broker

```csharp
if (builder.Environment.IsDevelopment())
{
    builder.AddWolverineInMemoryEventBus(assemblies: [typeof(Program).Assembly]);
}
else
{
    builder.AddWolverineEventBus(
        assemblies: [typeof(Program).Assembly],
        durabilityConnectionStringName: "messaging",
        configureMessagesTopologies: o => o.PublishToPrimaryExchange<OrderPlacedIntegrationEvent>());
}
```

Why this configuration: developers run the service with `dotnet run` and no Docker. Production uses RabbitMQ. Publishing and handler code are shared.

### 2. Integration tests with `WebApplicationFactory`

```csharp
public class OrdersApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["MessagingOptions:OutboxEnabled"] = "false",
            }));
    }
}
```

In the host's startup, choose `AddWolverineInMemoryEventBus` when the environment is `Testing`.

Why this configuration: events published by a command reach in-process handlers immediately, with `OutboxEnabled=false` there is no persistence step. The test can assert the handler's effect.

### 3. Modular monolith with durable local queues

```json
{
  "WolverineInMemoryBusOptions": {
    "EnableDurability": true,
    "UseDurableLocalQueues": true
  },
  "ConnectionStrings": {
    "wolverine": "Host=db;Database=app;Username=app;Password=secret"
  }
}
```

Why this configuration: modules communicate through integration events but run in one process. Durable local queues keep pending events across a restart, without operating RabbitMQ.

### 4. Switching later to RabbitMQ

Messages, handlers and publishing code do not change. Replace the registration with `AddWolverineEventBus`, add `PublishToPrimaryExchange` and `ListenToPrimaryExchange` for each message, and set `ConnectionStrings__rabbitmq`. See [Wolverine messaging (RabbitMQ)](/guide/modules/wolverine).

## Testing tips

- Publish, then wait for the handler using a `TaskCompletionSource` the handler completes. Wolverine local queues are asynchronous, so asserting immediately after `PublishAsync` can fail.
- Use a unique PostgreSQL schema or database per test run when durability is on.
- Keep the handler thin and test the command it dispatches separately.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| A message is published but no handler runs | The handler assembly was not passed in `assemblies`, or the handler's first parameter type differs from the published payload type. |
| `A PostgreSQL connection string is required when Wolverine in-memory durability is enabled.` | `EnableDurability` is `true` and neither `DurabilityConnectionString` nor a connection string named by `durabilityConnectionStringName` (default `wolverine`) is set. |
| Passing `exchangeOrTopic` or `queue` changes nothing | The in-memory bus ignores them. |
| Resolving `IBusDirectPublisher` gives a null implementation | This package does not replace it. Use `IExternalEventBus`. |
| Messages do not reach another service | In-memory messaging never leaves the process. Use the RabbitMQ package. |

## Next steps

- [Wolverine messaging (RabbitMQ)](/guide/modules/wolverine) for the production transport.
- [Messaging](/guide/modules/core/messaging) for envelopes, headers and `MessagingOptions`.
- [Events](/guide/modules/core/events) for integration events.
- [Local messaging tutorial](/tutorials/local-messaging)
