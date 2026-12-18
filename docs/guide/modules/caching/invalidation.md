---
title: Invalidation
description: Remove cached entries after commands succeed with InvalidateCacheRequest and InvalidateCachingBehavior, and handle stale data across instances.
---

# Invalidation

Invalidation removes cached entries after a request changes the data behind them. `Squirrel.Caching.Behaviors.InvalidateCachingBehavior<TRequest, TResponse>` runs for any Mediator request that implements `Squirrel.Abstractions.Caching.IInvalidateCacheRequest<TRequest, TResponse>`, and calls `ICacheService.RemoveAsync` for each key the request returns.

At a glance:

- Package: `Squirrel.Caching`
- Namespaces: `Squirrel.Caching`, `Squirrel.Caching.Behaviors`, `Squirrel.Abstractions.Caching`
- Install: `dotnet add package Squirrel.Caching`
- Registration: `builder.AddCustomCaching()` plus the behavior in `AddMediator` (see [Query caching](/guide/modules/caching/query-caching))
- Key types: `InvalidateCacheRequest<TRequest, TResponse>`, `IInvalidateCacheRequest<TRequest, TResponse>`, `IStreamInvalidateCacheRequest<TRequest, TResponse>`, `InvalidateCachingBehavior<TRequest, TResponse>`, `StreamInvalidateCachingBehavior<TRequest, TResponse>`

## How it works

The behavior reads the keys from the request before it calls the handler, runs the handler, and then removes every key. If the handler throws, the exception propagates and nothing is removed.

```mermaid
sequenceDiagram
    participant C as "Caller"
    participant B as "InvalidateCachingBehavior"
    participant H as "Command handler"
    participant S as "ICacheService"
    C->>B: "Send UpdateProductCommand"
    B->>B: "keys = request.CacheKeys(request)"
    B->>H: "next(request)"
    H-->>B: "ProductDto"
    loop "each key"
        B->>S: "RemoveAsync(key)"
    end
    B-->>C: "ProductDto"
```

The behavior logs `Cache data with cache key: ... invalidated` at `Debug` level for every removed key.

## Types

| Type | Kind | Purpose |
| --- | --- | --- |
| `IInvalidateCacheRequest<TRequest, TResponse>` | Interface | Contract with `Prefix` and `CacheKeys(request)`. |
| `IInvalidateCacheRequest<TRequest>` | Interface | Same contract with `Unit` as the response. |
| `InvalidateCacheRequest<TRequest, TResponse>` | Abstract class | Implements the interface. `Prefix` is virtual with the default `Ch_`. `CacheKeys` is abstract. |
| `InvalidateCacheRequest<TRequest>` | Abstract class | `Unit` variant of the base class. |
| `IStreamInvalidateCacheRequest<TRequest, TResponse>` | Interface | Contract for `IStreamRequest<TResponse>`. There is no concrete base class, so implement it directly. |
| `InvalidateCachingBehavior<TRequest, TResponse>` | Pipeline behavior | Removes keys after the handler returns. |
| `StreamInvalidateCachingBehavior<TRequest, TResponse>` | Stream behavior | Removes keys while streaming. |

Both behaviors declare `where TResponse : class`. A command that returns `Unit` (a struct) cannot be handled by `InvalidateCachingBehavior`, even though `InvalidateCacheRequest<TRequest>` exists. Return a small reference type, such as a DTO or result class, from commands that must invalidate.

> [!NOTE]
> `Prefix` is part of the contract but the behavior never reads it. Only the strings returned by `CacheKeys` are removed, so those strings must be complete keys.

## Defining an invalidating command

The key returned from the command must equal the key built by the query, so both sides use the same helper.

```csharp
using Squirrel.Abstractions.Commands;
using Squirrel.Caching;

namespace Orders.Products;

public sealed class UpdateProductCommand(Guid productId, string name, decimal price)
    : InvalidateCacheRequest<UpdateProductCommand, ProductDto>,
        ICommand<ProductDto>
{
    public Guid ProductId { get; } = productId;
    public string Name { get; } = name;
    public decimal Price { get; } = price;

    public override IEnumerable<string> CacheKeys(UpdateProductCommand request) =>
        [ProductCacheKeys.ById(request.ProductId)];
}

public sealed class UpdateProductCommandHandler(IProductRepository repository)
    : ICommandHandler<UpdateProductCommand, ProductDto>
{
    public async ValueTask<ProductDto> Handle(UpdateProductCommand command, CancellationToken cancellationToken)
    {
        var product = await repository.UpdateAsync(command.ProductId, command.Name, command.Price, cancellationToken);
        return new ProductDto(product.Id, product.Name, product.Price);
    }
}
```

`ProductCacheKeys.ById` is the helper defined in [Query caching](/guide/modules/caching/query-caching).

C# records cannot inherit from a class, so a `record` cannot derive from `InvalidateCacheRequest`. To keep a record, implement the interface directly:

```csharp
using Squirrel.Abstractions.Caching;
using Squirrel.Abstractions.Commands;

public sealed record DeleteProductCommand(Guid ProductId)
    : ICommand<DeleteProductResult>,
        IInvalidateCacheRequest<DeleteProductCommand, DeleteProductResult>
{
    public string Prefix => "Ch_";

    public IEnumerable<string> CacheKeys(DeleteProductCommand request) =>
        [ProductCacheKeys.ById(request.ProductId), "Ch_ProductList"];
}
```

A single command can return several keys, for example the entity page and the list that contains it.

## Stream requests

`StreamInvalidateCachingBehavior` handles `IStreamRequest<TResponse>` types that implement `IStreamInvalidateCacheRequest<TRequest, TResponse>`. It evaluates `CacheKeys` and removes the keys for every item the stream produces, before it yields that item. A stream that yields nothing removes nothing, and a stream with many items repeats the removals. Prefer a normal request for invalidation when you can.

## Transactions and ordering

The removal runs when the handler returns. If a transaction behavior wraps the same handler and commits later in the pipeline, the cache entry can be removed before the commit completes, and a concurrent reader can reload the old row and cache it again.

To avoid this, check the order of `PipelineBehaviors` in `AddMediator` (see the Mediator documentation for which end of the array is outermost) and make sure invalidation runs after the transaction commits, or invalidate from an event handler that runs after the commit.

## Tags

`InvalidateCachingBehavior` removes keys only. To invalidate by tag, call `ICacheService.RemoveByTagsAsync` from the handler or from a domain event handler. Tag removal is logical, and only entries stored with `GetOrCreateAsync` or `SetAsync` that passed the tag can be removed. See [Query caching](/guide/modules/caching/query-caching#tags).

```csharp
public sealed class ImportCompletedHandler(ICacheService cache) : IEventHandler<ProductsImported>
{
    public async ValueTask Handle(ProductsImported notification, CancellationToken cancellationToken) =>
        await cache.RemoveByTagsAsync(["products"], cancellationToken);
}
```

## Several instances

`RemoveAsync` goes through `HybridCache.RemoveAsync`: it clears the key in the calling instance's L1 memory cache and in L2 when an `IDistributedCache` is registered. It does not reach the L1 caches of other instances.

```mermaid
flowchart LR
    A["Instance A: command"] -->|"RemoveAsync"| LA["L1 of A"]
    A -->|"RemoveAsync"| L2["L2 (if registered)"]
    LB["L1 of B"] -.->|"stale until local expiry"| B["Instance B: query"]
```

Instance B can serve the old value until `LocalCacheExpirationTimeInMinute` (or the per-request local expiration) passes. Two ways to limit this:

1. Use a short local expiration for data that must be fresh, for example 15 to 60 seconds.
2. Broadcast the invalidation over Redis pub/sub so every instance removes its own copy. This is an application pattern, not behavior built into the package. See [Redis pub/sub](/guide/modules/caching/redis-pubsub#broadcasting-invalidation).

## Testing

Use the recording fake `InMemoryCacheService` from [Query caching](/guide/modules/caching/query-caching#testing-cached-requests) (any `ICacheService` fake works) and call the behavior directly:

```csharp
using Microsoft.Extensions.Logging.Abstractions;
using Squirrel.Caching.Behaviors;
using Xunit;

public class InvalidateCachingBehaviorTests
{
    [Fact]
    public async Task Removes_query_key_after_handler_returns()
    {
        var cache = new InMemoryCacheService();
        var id = Guid.NewGuid();
        await cache.SetAsync(ProductCacheKeys.ById(id), new ProductDto(id, "Desk", 120m));

        var behavior = new InvalidateCachingBehavior<UpdateProductCommand, ProductDto>(
            NullLogger<InvalidateCachingBehavior<UpdateProductCommand, ProductDto>>.Instance,
            cache
        );
        var command = new UpdateProductCommand(id, "Desk", 99m);

        await behavior.Handle(
            command,
            CancellationToken.None,
            (c, ct) => ValueTask.FromResult(new ProductDto(c.ProductId, c.Name, c.Price))
        );

        Assert.False(await cache.ExistsAsync(ProductCacheKeys.ById(id)));
    }
}
```

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Entry is still cached after the command | The key from `CacheKeys` differs from the query key (case, separators, missing parts), or the behavior is not registered. |
| Compile error: record cannot derive from `InvalidateCacheRequest` | Use a class, or implement `IInvalidateCacheRequest<TRequest, TResponse>` in the record. |
| Command returning `Unit` is not invalidating | `TResponse : class` excludes `Unit`. Return a reference type. |
| Other instances still show old data | Their L1 entry has not expired. Shorten the local expiration or broadcast the invalidation. |
| Nothing is removed and the handler throws | Expected. Keys are removed only after the handler returns. |
| Old value comes back after invalidation | A reader reloaded the value before the transaction committed. Invalidate after the commit. |

## Usage scenarios

### Single instance with in-memory cache

A small internal API runs as one process, so L1 is enough.

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 30,
    "LocalCacheExpirationTimeInMinute": 30,
    "RedisDistributedCacheOptions": { "ConnectionString": "localhost:6379" }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=30
CacheOptions__LocalCacheExpirationTimeInMinute=30
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

Why this configuration: with one instance, `RemoveAsync` clears the only L1 there is, so long lifetimes are safe and invalidation alone keeps data fresh.

### Several instances with short local lifetimes

An API runs on three replicas behind a load balancer and a user must see their own edit within a minute.

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 30,
    "LocalCacheExpirationTimeInMinute": 0.5,
    "RedisDistributedCacheOptions": { "ConnectionString": "redis:6379" }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=30
CacheOptions__LocalCacheExpirationTimeInMinute=0.5
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis:6379
```

Why this configuration: the shared L2 entry is removed by the invalidating instance, and other replicas keep an old L1 copy for at most 30 seconds.

### Invalidation broadcast over Redis

Replicas must drop a key immediately after any replica changes it. Combine the behavior with the pub/sub service: the invalidating command publishes the key, and a hosted service on every instance removes it.

```csharp
public sealed record CacheKeyInvalidated(string Key);

public sealed class CacheInvalidationListener(IRedisPubSubService pubSub, ICacheService cache) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        pubSub.SubscribeAsync<CacheKeyInvalidated>(async (_, message) => await cache.RemoveAsync(message.Key));
}
```

```bash
CacheOptions__LocalCacheExpirationTimeInMinute=5
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis:6379
```

Why this configuration: pub/sub is not durable, so a replica that was offline misses messages. Keep a moderate local expiration as the fallback. The full pattern is in [Redis pub/sub](/guide/modules/caching/redis-pubsub#broadcasting-invalidation).

### Tag-based invalidation after bulk changes

A nightly import rewrites thousands of products, and listing each key is impractical.

```csharp
await cache.SetAsync(key, value, tags: ["products"]);
// after the import
await cache.RemoveByTagsAsync(["products"]);
```

```bash
CacheOptions__ExpirationTimeInMinute=60
CacheOptions__LocalCacheExpirationTimeInMinute=5
```

Why this configuration: tag removal is logical and cheap, and the remaining values age out at the configured lifetimes. Entries written by `CachingBehavior` carry no tags, so this scenario applies to entries you store through `ICacheService`.

### Multi-tenant keys

Each tenant has its own cached settings, and updating one tenant must not clear the others.

```csharp
public override IEnumerable<string> CacheKeys(UpdateTenantSettingsCommand request) =>
    [Squirrel.Caching.CacheKey.With("Ch_TenantSettings", request.TenantId)];
```

```bash
CacheOptions__MaximumKeyLength=256
```

Why this configuration: the tenant id is part of both the query key and the invalidation key, so only that tenant's entry is removed.

## Next steps

- [Query caching](/guide/modules/caching/query-caching): build the keys that invalidation removes.
- [Redis pub/sub](/guide/modules/caching/redis-pubsub): broadcast invalidations to other instances.
- [Configuration](/guide/modules/caching/configuration): tune local and distributed lifetimes.
