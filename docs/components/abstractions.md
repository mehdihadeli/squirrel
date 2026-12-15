# Squirrel.Abstractions

Interfaces and value types shared by Squirrel applications and infrastructure adapters. It has no implementations, no extension methods, and no options.

## Install

```bash
dotnet add package Squirrel.Abstractions
```

## Register

This package has no registration method. Reference it from application code, then register the implementation from the package that provides it, for example `Squirrel.Core` or `Squirrel.Persistence.EfCore.Postgres`.

## Contracts

| Area | Contracts | Purpose |
| --- | --- | --- |
| Messaging | `IMessage`, `IIntegrationEvent`, `IAsyncCommand` | Marker contracts for events and asynchronous commands. |
| Queries | `IQuery<TResponse>` | Read requests that return a typed response. |
| Caching | `ICacheQuery<TRequest, TResponse>`, `IInvalidateCacheRequest<TRequest, TResponse>` | Cacheable queries and cache invalidation requests. |
| Event bus | `IExternalEventBus` | Publishes integration events without a transport dependency. |
| Serialization | `ISerializer`, `IMessageSerializer` | Serialization contracts implemented by serialization packages. |
| Persistence | `IMongoDbContext` | Context contract used by the MongoDB integration. |

## Example

```csharp
public sealed record OrderPlaced(Guid OrderId) : IIntegrationEvent;

public sealed class GetOrder : IQuery<OrderDetails>
{
    public required Guid OrderId { get; init; }
}
```

Referencing only this package keeps domain and application code free of infrastructure dependencies.
