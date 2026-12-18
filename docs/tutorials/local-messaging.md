---
title: Handle events locally
description: Publish an integration event and handle it with the in-memory Wolverine bus, with notes on the outbox switch, testing and moving to RabbitMQ.
---

# Handle events locally

This tutorial publishes an integration event and handles it with the in-memory Wolverine bus, so no RabbitMQ is needed.

In Food Delivery Catalogs, product creation and stock changes have versioned integration contracts and explicit publish topology. This smaller example demonstrates the local transport only; it does not reproduce that service's database transaction, mapper or RabbitMQ topology. See [Events and messaging](/guide/concepts/events-and-messaging#catalog-product-example).

## 1. Add the package

```bash
dotnet add package Squirrel.Integration.Wolverine.InMemory
```

## 2. Define the event

Integration events implement `IIntegrationEvent` from `Squirrel.Abstractions`:

```csharp
public sealed record OrderPlaced(Guid OrderId, DateTimeOffset PlacedAt) : IIntegrationEvent;
```

## 3. Write a handler

Wolverine discovers handlers by convention in the assemblies you pass at registration:

```csharp
public class OrderPlacedHandler
{
    public void Handle(OrderPlaced message, ILogger<OrderPlacedHandler> logger) =>
        logger.LogInformation("Order {OrderId} placed at {PlacedAt}", message.OrderId, message.PlacedAt);
}
```

## 4. Register the bus

```csharp
builder.AddWolverineInMemoryEventBus(
    assemblies: [typeof(OrderPlacedHandler).Assembly]);
```

See [Wolverine InMemory](/guide/modules/wolverine-inmemory) for every parameter and for the optional PostgreSQL durability.

## 5. Publish the event

Inject `IExternalEventBus` and publish:

```csharp
app.MapPost("/orders", async (IExternalEventBus bus, CancellationToken ct) =>
{
    var orderId = Guid.NewGuid();
    await bus.PublishAsync(new OrderPlaced(orderId, DateTimeOffset.UtcNow), ct);
    return Results.Accepted(value: new { orderId });
});
```

Call `POST /orders` and watch the log line written by the handler. Delivery is asynchronous: the response may arrive before the handler runs.

## 6. Understand the outbox switch

`MessagingOptions__OutboxEnabled` (default `true`) selects between publishing through the persistence service and publishing straight to the bus. For the in-memory package both end in `IMessageBus.PublishAsync`. This alone does not make the application database transaction and message publication atomic. Verify durable storage and transaction integration before relying on an outbox in production.

## 7. Test it

Complete a `TaskCompletionSource` from the handler and await it in the test, because asserting right after `PublishAsync` can fail. See the testing section in [Wolverine InMemory](/guide/modules/wolverine-inmemory).

## Move to RabbitMQ

For production, replace the package and registration with [Wolverine](/guide/modules/wolverine). The handler and event stay the same. Add the topology helpers there so the event is published to and consumed from RabbitMQ. Concepts such as at-least-once delivery, idempotent handlers and the outbox are in [Events and messaging](/guide/concepts/events-and-messaging).

## Variations

| Goal | Use |
| --- | --- |
| Use in-memory in tests, RabbitMQ in production | Choose the registration by environment, as shown in the scenarios of the module page. |
| Modules talking to each other | [Modular composition](/guide/concepts/modular-composition). |
| Events from aggregates | [Events](/guide/modules/core/events). |

## Next steps

- Continue with [Add observability](/tutorials/observability).
