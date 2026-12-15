# Handle events locally

This tutorial publishes an integration event and handles it with the in-memory Wolverine bus, so no RabbitMQ is needed.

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

Call `POST /orders` and watch the log line written by the handler.

## Move to RabbitMQ

For production, replace the package and registration with [Wolverine](/guide/modules/wolverine). The handler and event stay the same. Add the topology helpers there so the event is published to and consumed from RabbitMQ.
