---
title: Messaging
description: Message base records, envelopes, headers, MessagingOptions, the in-process MessagePublisher and the null services in Squirrel.Core (package Squirrel.CoreKit).
---

# Messaging

The `Squirrel.Core.Messages` namespace holds the building blocks for sending facts and requests between parts of a service and between services: the `Message` and `IntegrationEvent` base records, the `MessageEnvelope<T>` wrapper with its metadata, the header name constants, the `MessagingOptions` switches, the in-process `MessagePublisher`, and a set of `Null*` services that make the framework run without a broker. The contracts (`IMessage`, `IMessagePublisher`, `IExternalEventBus`, `IMessagePersistenceService` and others) live in `Squirrel.Abstractions.Messages`.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions`)
- Namespaces: `Squirrel.Core.Messages`, `Squirrel.Core.Messages.Extensions`, `Squirrel.Core.Messages.MessagePersistence`, `Squirrel.Core.Scheduler`, `Squirrel.Abstractions.Messages`, `Squirrel.Abstractions.Messages.MessagePersistence`, `Squirrel.Abstractions.Scheduler`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: `builder.AddCoreServices()` registers all types described here. The `AddMessages` method is `internal` and cannot be called on its own.
- Options: `MessagingOptions`, bound from the `MessagingOptions` configuration section
- Key types: `Message`, `IntegrationEvent`, `MessageEnvelope<T>`, `MessageEnvelopeFactory`, `MessageHeaders`, `MessagePublisher`, `MessageMetadataAccessor`, `NullExternalEventBus`, `NullIBusDirectPublisher`, `NullMessagePersistenceService`, `NullCommandScheduler`, `NullMediator`

> [!NOTE]
> The project is named `Squirrel.Core`, but its NuGet `PackageId` is `Squirrel.CoreKit`. Use `Squirrel.CoreKit` in `dotnet add package` and `PackageReference`.

## Why messages and envelopes

A domain event is a fact inside one aggregate. As soon as that fact has to leave the aggregate, the service, or the process, it becomes a message: a serializable object with an identity, a creation time and routing information. Squirrel separates the two parts of that idea:

- The payload is a record that implements `IMessage` (an integration event, an async command, or any custom message). It carries business data only.
- The envelope (`IMessageEnvelope<T>`) wraps the payload with metadata: message id, correlation id, causation id, type name, name, headers and timestamps. Transports, the outbox and consumers work with the envelope and never need to inspect payload types to find out where a message came from.

This is the Envelope Wrapper pattern. The practical benefit is that tracing, deduplication and routing code is written once against the metadata instead of in every handler.

```mermaid
flowchart LR
    A["Aggregate / handler"] --> B["IntegrationEvent (payload)"]
    B --> C["MessageEnvelopeFactory.From"]
    M["IMessageMetadataAccessor"] -->|"correlation id"| C
    C --> D["MessageEnvelope of T"]
    D --> E{"IExternalEventBus"}
    E -->|"OutboxEnabled = true"| F["IMessagePersistenceService (outbox)"]
    E -->|"OutboxEnabled = false"| G["IBusDirectPublisher"]
    F --> H["Broker"]
    G --> H
```

## Message base types

### Message

`Squirrel.Core.Messages.Message` is an abstract record that implements `Squirrel.Abstractions.Messages.IMessage`.

| Member | Type | Value | Purpose |
| --- | --- | --- | --- |
| `MessageId` | `Guid` | `Guid.CreateVersion7()` | Message identity. |
| `Created` | `DateTime` | `DateTime.Now` at construction | Local creation time. |

> [!WARNING]
> `MessageId` is declared as an expression-bodied property (`public Guid MessageId => Guid.CreateVersion7();`), so every read returns a new Guid. The value is not stable across reads and is not stored on the instance. Code that needs a stable id, such as the factory and the event publishers, reads `MessageId` once and copies the result into the envelope metadata. Do not use `message.MessageId` on the payload for deduplication after the envelope has been created; use `envelope.Metadata.MessageId`.

### IntegrationEvent

`Squirrel.Core.Messages.IntegrationEvent` extends `Message` and implements `IIntegrationEvent`. It adds no members; it is the marker base for events that cross service boundaries.

```csharp
using Squirrel.Core.Messages;

namespace Orders.Contracts.IntegrationEvents;

public record OrderPlacedIntegrationEvent(Guid OrderId, Guid CustomerId, decimal Total) : IntegrationEvent;
```

Keep integration event records in a contracts assembly that other services can reference, and avoid exposing domain types in them. See [Events](/guide/modules/core/events) for how a domain event is wrapped or mapped into an integration event.

## Message envelopes

### MessageEnvelope

`MessageEnvelope<T>` is a record `(T Message, MessageEnvelopeMetadata Metadata)` with the constraint `T : class, IMessage`. It implements `IMessageEnvelope<T>`, which extends the non-generic `IMessageEnvelopeBase` (`object Message`, `MessageEnvelopeMetadata Metadata`). The metadata property is typed as the concrete `MessageEnvelopeMetadata`, not an interface, because an interface-typed constructor parameter cannot be deserialized.

### MessageEnvelopeMetadata

`Squirrel.Abstractions.Messages.MessageEnvelopeMetadata` is a record with positional and init members:

| Member | Type | Default | Purpose |
| --- | --- | --- | --- |
| `MessageId` | `Guid` | required | Id of the message. |
| `CorrelationId` | `Guid` | required | Id shared by every message in one logical flow. |
| `MessageType` | `string` | required | Type identifier. The factory uses `TypeMapper.AddShortTypeName(type)`. |
| `Name` | `string` | required | Short name. The factory uses the type name in underscore case (`OrderPlacedIntegrationEvent` becomes `order_placed_integration_event`). |
| `CausationId` | `Guid?` | required, may be null | Id of the message that caused this one. |
| `Headers` | `IDictionary<string, object?>` | empty dictionary | Free-form headers, see [Message headers](#message-headers). |
| `Created` | `DateTime` | `DateTime.Now` | Local creation time of the envelope. |
| `CreatedUnixTime` | `long?` | `DateTimeOffset.Now.ToUnixTimeSeconds()` | Creation time in Unix seconds. |

### MessageEnvelopeFactory

`Squirrel.Core.Messages.MessageEnvelopeFactory` is a static class that builds envelopes. It has four `From` overloads:

| Overload | Returns | Use |
| --- | --- | --- |
| `From<T>(T data, MessageEnvelopeMetadata metadata)` | `IMessageEnvelope<T>` | You already have metadata, for example from a transport envelope. |
| `From(object data, MessageEnvelopeMetadata metadata)` | `IMessageEnvelopeBase` | The payload type is only known at runtime. Uses reflection to close the generic method. |
| `From<T>(T data, Guid correlationId, Guid? cautionId = null, IDictionary<string, object?>? headers = null)` | `IMessageEnvelope<T>` | Build metadata from the payload and a correlation id. |
| `From(object data, Guid correlationId, Guid? cautionId = null, IDictionary<string, object?>? headers = null)` | `IMessageEnvelopeBase` | Same, with a runtime payload type. |

The metadata-building overload sets `MessageId` from `data.MessageId`, `MessageType` from `TypeMapper.AddShortTypeName(data.GetType())`, `Name` from the underscore-cased type name, and `Headers` from the argument or an empty dictionary.

> [!NOTE]
> The parameter is spelled `cautionId` in the signature, but it is stored in `MessageEnvelopeMetadata.CausationId`. The same spelling appears in `IMessageMetadataAccessor.GetCautionId()`. Both mean causation id.

```csharp
using Squirrel.Abstractions.Messages;
using Squirrel.Core.Messages;

namespace Orders.Application;

public class OrderEnvelopeBuilder(IMessageMetadataAccessor metadataAccessor)
{
    public IMessageEnvelope<OrderPlacedIntegrationEvent> Build(OrderPlacedIntegrationEvent integrationEvent)
    {
        var correlationId = metadataAccessor.GetCorrelationId();

        return MessageEnvelopeFactory.From(
            integrationEvent,
            correlationId,
            cautionId: integrationEvent.MessageId,
            headers: new Dictionary<string, object?>
            {
                [MessageHeaders.Name] = "order_placed",
                [MessageHeaders.Queue] = "order_placed",
            }
        );
    }
}
```

The runtime-typed overloads find the generic method by name and parameter count through reflection, so they are slower than the generic ones. Prefer the generic overloads when the type is known at compile time.

### Stream event envelopes

Events read back from an event store use a parallel pair of types. `StreamEventEnvelope<T>` is a record `(T Data, StreamEventMetadata? Metadata)` with `T : class, IDomainEvent`. `StreamEventMetadata` (in `Squirrel.Abstractions.Messages`) holds `EventId` (string), `StreamPosition` (ulong), `LogPosition` (ulong, nullable) and an optional OpenTelemetry `PropagationContext`. `StreamEventEnvelopeFactory.From` has generic and runtime-typed overloads taking either a metadata object or `(eventId, streamPosition, logPosition)`. The persistence modules for EventStoreDB, Marten and the in-memory event store use this factory when reading streams. See [Event sourcing](/guide/modules/core/event-sourcing).

## Message headers

`Squirrel.Core.Messages.MessageHeaders` is a static class of string constants used as keys in `MessageEnvelopeMetadata.Headers` and in the propagated header store.

| Constant | Value |
| --- | --- |
| `MessageId` | `message-id` |
| `CorrelationId` | `correlation-id` |
| `CausationId` | `causation-id` |
| `TraceId` | `trace-id` |
| `SpanId` | `span-id` |
| `ParentSpanId` | `parent-id` |
| `Name` | `name` |
| `Type` | `type` |
| `Created` | `created` |
| `ExchangeOrTopic` | `exchange-topic` |
| `Queue` | `queue` |

The Wolverine event bus uses `Name`, `ExchangeOrTopic` and `Queue` to describe the target when it builds an envelope from a bare message. Use the constants instead of string literals so a rename stays in one place.

## Metadata accessor

`IMessageMetadataAccessor` has two methods. `Squirrel.Core.Messages.MessageMetadataAccessor` implements it on top of ASP.NET Core's `HeaderPropagationValues`.

| Method | Behavior |
| --- | --- |
| `Guid GetCorrelationId()` | Returns the correlation id stored under `correlation-id`. If none exists, generates `Guid.CreateVersion7()`, stores it in the propagated headers and returns it. |
| `Guid? GetCautionId()` | Returns the causation id stored under `causation-id`, or `null` when none is stored. |

It is registered as scoped. Within one request or one consumed message every caller gets the same correlation id, so all messages published during that scope share it. This is what lets traces and logs of a command, its domain events and the resulting integration events be joined. The `HeaderPropagationStoreExtensions` in `Squirrel.Core.Web.Extensions` add and read message id, name, type, causation id and created time in the same store.

> [!IMPORTANT]
> `MessageMetadataAccessor` needs `HeaderPropagationValues` from `Microsoft.AspNetCore.HeaderPropagation`, which is only populated in an ASP.NET Core pipeline with header propagation configured. In a console host or worker without it, `Headers` may be `null`, and `GetCorrelationId()` then returns a fresh Guid on every call, because there is nowhere to store it. The Wolverine consumer calls `WolverineConsumerExecutor.ExecuteAsync` to initialize propagation for each consumed message.

## Messaging options

`Squirrel.Core.Messages.MessagingOptions` is registered with `AddValidationOptions<MessagingOptions>()`, so it binds from the `MessagingOptions` section, is validated at first use and is also injectable as a plain `MessagingOptions` singleton.

| Property | Type | Default | Env var | Purpose |
| --- | --- | --- | --- | --- |
| `OutboxEnabled` | `bool` | `true` | `MessagingOptions__OutboxEnabled` | When `true`, the broker-backed event buses store outgoing envelopes through `IMessagePersistenceService.AddPublishMessageAsync` instead of publishing immediately. When `false`, they call `IBusDirectPublisher`. |
| `InboxEnabled` | `bool` | `true` | `MessagingOptions__InboxEnabled` | Intended to enable inbox storage for incoming messages. |

> [!WARNING]
> In the current source `InboxEnabled` is declared and bound but is not read by any code in this repository. Setting it has no effect today. `OutboxEnabled` is read by `WolverineEventBus` and `WolverineInMemoryEventBus`; `Squirrel.Core` itself does not check it.

Minimal configuration (these are the defaults, so the section can be omitted):

```json
{
  "MessagingOptions": {
    "OutboxEnabled": true
  }
}
```

All options:

```json
{
  "MessagingOptions": {
    "OutboxEnabled": true,
    "InboxEnabled": true
  }
}
```

```bash
MessagingOptions__OutboxEnabled=true
MessagingOptions__InboxEnabled=true
```

## In-process message publishing

`Squirrel.Core.Messages.MessagePublisher` implements `IMessagePublisher`. It delivers a message or envelope to handlers in the same process, without a broker. It is registered as a singleton and requires a Polly `AsyncPolicyWrap` in the container; that policy is provided by [Resiliency](/guide/modules/resiliency).

`IMessagePublisher` has three `Publish` overloads:

| Overload | Handler contract |
| --- | --- |
| `Publish<TMessage>(TMessage message, CancellationToken)` with `TMessage : class, IMessage` | `IMessageHandler<TMessage>` |
| `Publish<TMessage>(IMessageEnvelope<TMessage> messageEnvelope, CancellationToken)` | `IMessageEnvelopeHandler<TMessage>` |
| `Publish<TStreamEvent>(IStreamEventEnvelope<TStreamEvent> streamEventEnvelope, CancellationToken)` with `TStreamEvent : class, IDomainEvent` | `IStreamEnvelopeHandler<TStreamEvent>` |

For each overload the publisher resolves all registered handlers of the closed type, runs them concurrently with `Task.WhenAll`, and executes the whole call inside the `AsyncPolicyWrap`. A null argument throws `ArgumentNullException`. If there are no handlers, the call completes without error.

```mermaid
sequenceDiagram
    participant C as Caller
    participant P as MessagePublisher
    participant W as AsyncPolicyWrap
    participant H1 as Handler 1
    participant H2 as Handler 2
    C->>P: Publish(message)
    P->>P: Resolve handlers (cached per type)
    P->>W: ExecuteAsync(delegate)
    W->>H1: Handle(message)
    W->>H2: Handle(message)
    H1-->>W: done
    H2-->>W: done
    W-->>C: completed
```

> [!IMPORTANT]
> The handler list is cached per message type the first time that type is published, in a static-lifetime singleton. Handlers are resolved from the root `IServiceProvider` at that moment, and the same handler instances are reused for later calls. Handlers are registered as transient, but they are effectively held for the life of the publisher, so do not inject scoped services into them. Inject `IServiceScopeFactory` and create a scope inside `Handle` when scoped dependencies are needed.

### Handler registration

`AddCoreServices` scans the assemblies that reference `Squirrel.Core` with Scrutor and registers every class that implements `IMessageHandler<>` or `IMessageEnvelopeHandler<>` as its closed interface and as itself, with a transient lifetime and an append strategy. A class may handle several message types.

```csharp
using Squirrel.Abstractions.Messages;

namespace Orders.Application.Handlers;

public class OrderPlacedHandler(ILogger<OrderPlacedHandler> logger)
    : IMessageHandler<OrderPlacedIntegrationEvent>
{
    public Task Handle(OrderPlacedIntegrationEvent message, CancellationToken cancellationToken = default)
    {
        logger.LogInformation("Order {OrderId} placed", message.OrderId);
        return Task.CompletedTask;
    }
}

public class OrderPlacedAuditHandler : IMessageEnvelopeHandler<OrderPlacedIntegrationEvent>
{
    public Task Handle(
        IMessageEnvelope<OrderPlacedIntegrationEvent> messageEnvelope,
        CancellationToken cancellationToken = default
    )
    {
        var correlationId = messageEnvelope.Metadata.CorrelationId;
        return Task.CompletedTask;
    }
}
```

> [!NOTE]
> The third scan in `AddMessageHandler` targets `IStreamEventEnvelope<>` rather than `IStreamEnvelopeHandler<>`. As written it registers classes that implement the envelope interface, not stream event handlers. If you implement `IStreamEnvelopeHandler<TStreamEvent>`, register it yourself (for example `services.AddTransient<IStreamEnvelopeHandler<OrderCreated>, OrderCreatedProjection>()`), otherwise `Publish` will find no handlers.

`InternalEventBus` (see [Events](/guide/modules/core/events)) is the usual caller of `MessagePublisher`: it forwards envelopes and stream envelopes to `Publish` inside the same policy wrapper.

## Services without a broker

`Squirrel.Core` ships null implementations so a service starts and runs before any broker, outbox or scheduler package is added. All of them do nothing and return a completed task unless noted.

| Type | Implements | Registration | Behavior |
| --- | --- | --- | --- |
| `NullExternalEventBus` | `IExternalEventBus` | transient, `AddTransient` | Every `PublishAsync` overload is a no-op. Integration events are silently dropped. |
| `NullIBusDirectPublisher` | `IBusDirectPublisher` | transient, `AddTransient` | Every `PublishAsync` overload is a no-op. |
| `NullMessagePersistenceService` | `IMessagePersistenceService` | scoped, `TryAddScoped` | `AddPublishMessageAsync`, `AddInternalMessageAsync` and `AddNotificationAsync` do nothing. `AddReceivedMessageAsync` invokes `dispatchAction(messageEnvelope)` immediately, so received messages are still processed, without inbox storage. |
| `NullCommandScheduler` (`Squirrel.Core.Scheduler`) | `ICommandScheduler` | transient, registered by the command bus setup | All five `ScheduleAsync` and `ScheduleRecurringAsync` overloads are no-ops. Scheduled commands never run. |
| `NullMediator` | `Mediator.IMediator` | scoped, `TryAddScoped` | Every `Send`, `CreateStream` and `Publish` method throws `NotImplementedException`. |

The external bus and bus direct publisher use `AddTransient` rather than `TryAdd...` on purpose: messaging packages replace them with `ServiceDescriptor` replacement, and a `TryAdd` ordering would let the null version win. `AddWolverineEventBus` and `AddWolverineInMemoryEventBus` call `Services.Replace` for `IExternalEventBus` and `IMessagePersistenceService` (and the Wolverine bus also replaces `IBusDirectPublisher`), so call them after `AddCoreServices`.

> [!WARNING]
> `NullExternalEventBus` fails silently. A service that publishes integration events and has no messaging package will appear to work while nothing is sent. Check the startup logs and the registered `IExternalEventBus` when events do not arrive. `NullMediator` behaves differently: it throws, which signals that the Mediator source generator was not wired in.

### Message persistence

`IMessagePersistenceService` (namespace `Squirrel.Abstractions.Messages.MessagePersistence`) is the contract for the outbox, inbox and internal-processing stores:

| Method | Purpose |
| --- | --- |
| `AddPublishMessageAsync(IMessageEnvelopeBase, CancellationToken)` | Store an outgoing envelope in the outbox, in the caller's transaction. |
| `AddReceivedMessageAsync<TMessage>(IMessageEnvelopeBase, Func<IMessageEnvelopeBase, Task> dispatchAction, CancellationToken)` | Record an incoming message and run `dispatchAction` once. |
| `AddInternalMessageAsync<TInternalCommand>(TInternalCommand, CancellationToken)` with `TInternalCommand : IInternalCommand` | Store an internal command for later processing. |
| `AddNotificationAsync<TDomainNotification>(TDomainNotification, CancellationToken)` with `TDomainNotification : IDomainNotificationEvent<IDomainEvent>` | Store a domain notification event for processing after commit. |

Real implementations are in [Wolverine](/guide/modules/wolverine) (`WolverineMessagePersistenceService`) and [Wolverine in-memory](/guide/modules/wolverine-inmemory) (`WolverineInMemoryMessagePersistenceService`). `Squirrel.Core.Messages.MessagePersistence.IMessagePersistenceConnectionFactory` is an empty marker interface that extends `IConnectionFactory` from `Squirrel.Abstractions.Persistence.EfCore`; it lets a persistence module expose a dedicated database connection for the message store. Nothing in `Squirrel.Core` itself registers or consumes it.

`AsyncCommandBus.SendExternalAsync` and the domain event publisher use `IMessagePersistenceService.AddPublishMessageAsync` directly, so those paths use the outbox regardless of `OutboxEnabled`.

### Scheduler contracts

`Squirrel.Abstractions.Scheduler` defines `ICommandScheduler` (immediate, delayed with `DateTimeOffset scheduleAt`, and recurring with a cron expression), `IMessageScheduler` (`ScheduleAsync(IMessage)` and an array overload) and `IScheduler`, which combines both. `Squirrel.Core` only supplies `NullCommandScheduler`. A real scheduler must come from another package.

## Usage scenarios

### Local development without a broker

Run the service with only `Squirrel.CoreKit`. Commands, queries and domain events work, integration events go to `NullExternalEventBus`, and no outbox rows are written. Use this when you are building domain logic and do not need cross-service delivery.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();

var app = builder.Build();
app.Run();
```

Configuration is optional; the defaults apply. To set them explicitly:

```json
{ "MessagingOptions": { "OutboxEnabled": true, "InboxEnabled": true } }
```

Environment form: `MessagingOptions__OutboxEnabled=true`, `MessagingOptions__InboxEnabled=true`.

Why this configuration: nothing leaves the process, so there is nothing to configure. The trade-off is silent loss of integration events and no scheduling.

### Reliable publishing with the outbox

Choose this for production services whose integration events must not be lost when the database commit succeeds. Add the Wolverine package after the core services, so its registrations replace the null ones.

```csharp
builder.AddCoreServices();
builder.AddWolverineEventBus();
```

```json
{
  "MessagingOptions": {
    "OutboxEnabled": true,
    "InboxEnabled": true
  }
}
```

```bash
MessagingOptions__OutboxEnabled=true
MessagingOptions__InboxEnabled=true
```

Why this configuration: with `OutboxEnabled` true the event bus calls `IMessagePersistenceService.AddPublishMessageAsync`, so the envelope is stored with the business change and delivered afterwards. The price is a slightly delayed delivery and the need for durable storage. See [Wolverine](/guide/modules/wolverine) for the transport settings.

### Direct publishing without the outbox

Use this for non-critical notifications, load tests, or when the broker already guarantees durability at the edge and you accept the risk of a message being sent for a rolled-back transaction.

```json
{
  "MessagingOptions": {
    "OutboxEnabled": false
  }
}
```

```bash
MessagingOptions__OutboxEnabled=false
```

```csharp
builder.AddCoreServices();
builder.AddWolverineEventBus();
```

Why this configuration: `WolverineEventBus` then sends the envelope straight through `IBusDirectPublisher`. Latency is lower, but a crash between commit and publish loses the message, and a failed commit can still publish.

### In-process handlers inside a modular monolith

Use `IMessagePublisher` when several modules live in one process and you want decoupled handlers without a broker. Register handlers by implementing `IMessageHandler<TMessage>`; the assembly scan picks them up.

```csharp
using Squirrel.Abstractions.Messages;

namespace Orders.Application;

public class PlaceOrderService(IMessagePublisher publisher)
{
    public async Task Place(Guid orderId, Guid customerId, decimal total, CancellationToken ct)
    {
        await publisher.Publish(new OrderPlacedIntegrationEvent(orderId, customerId, total), ct);
    }
}
```

Why this configuration: delivery is synchronous within the call, runs under the shared resilience policy, and needs no `MessagingOptions` at all. Handlers must not depend on scoped services and run concurrently, so they must not rely on a fixed order.

### Unit testing code that publishes messages

In tests, keep `NullExternalEventBus` for code that must not hit a broker, and use the factory to build the envelopes you expect. No options are required.

```csharp
using Squirrel.Abstractions.Messages;
using Squirrel.Core.Messages;

var envelope = MessageEnvelopeFactory.From(
    new OrderPlacedIntegrationEvent(Guid.NewGuid(), Guid.NewGuid(), 10m),
    correlationId: Guid.NewGuid()
);

IExternalEventBus bus = new NullExternalEventBus();
await bus.PublishAsync(envelope);

// envelope.Metadata.Name is "order_placed_integration_event"
```

Why this configuration: the null types need no container or configuration, and asserting on `Metadata.CorrelationId` and `Metadata.Name` checks the contract consumers rely on. The null bus records nothing, so to assert on what was sent, write a fake that implements `IExternalEventBus` directly.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Integration events never reach the broker | `NullExternalEventBus` is still registered. Add a messaging package after `AddCoreServices`. |
| Outbox table stays empty | `NullMessagePersistenceService` is active, or `OutboxEnabled` is `false` and the bus publishes directly. |
| `Publish` completes but no handler runs | No `IMessageHandler<TMessage>` registered in an assembly that references `Squirrel.Core`, or a stream handler was not registered manually. |
| Handler sees stale scoped state | Handlers are cached for the lifetime of the singleton `MessagePublisher`. Resolve scoped services through a created scope. |
| Different correlation ids inside one flow | `HeaderPropagationValues` has no storage in the current host. Use an ASP.NET Core pipeline with header propagation or a consumer wrapper that initializes it. |
| `NotImplementedException` from `IMediator` | `NullMediator` is the fallback. The Mediator source generator registration is missing. |
| Resolving `IMessagePublisher` fails | No `AsyncPolicyWrap` registered. Add [Resiliency](/guide/modules/resiliency). |

## Next steps

- [Events](/guide/modules/core/events) for domain events, notification events and how integration events are produced.
- [Commands and queries](/guide/modules/core/commands-and-queries) for `IAsyncCommand` and the async command bus.
- [Wolverine](/guide/modules/wolverine) and [Wolverine in-memory](/guide/modules/wolverine-inmemory) for the real event bus and outbox.
- [Events and messaging concepts](/guide/concepts/events-and-messaging) for outbox and inbox background.
