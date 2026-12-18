---
title: Cache a query
description: Cache a Mediator query result with CacheQuery, build per-entity cache keys, invalidate them after an update, and register the caching behaviors in the pipeline.
---

# Cache a query

This tutorial caches a query result and removes it after the underlying data changes. It assumes the host from [Build your first service](/tutorials/first-service).

The Food Delivery Catalogs service uses this pattern for product-by-ID reads: its query includes the product ID in the key, and its update feature defines the matching invalidation key. The snippets below adapt the idea to Squirrel's current APIs; they are not a copy of that service.

## 1. Add the package and a Redis connection

```bash
dotnet add package Squirrel.Caching
docker run -d --name redis -p 6379:6379 redis:7
```

`AddCustomCaching` always configures Redis, so a reachable server is required.

```json
{
  "CacheOptions": {
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

## 2. Register caching

```csharp
builder.AddCustomCaching();
```

Pass a connection string name, such as `builder.AddCustomCaching("redis")`, to let .NET Aspire supply the connection. See [Caching](/guide/modules/caching).

## 3. Make the query cacheable

Derive the query from `CacheQuery` and override `CacheKey` so each product gets its own entry:

```csharp
using Squirrel.Caching;

public sealed record ProductDto(Guid Id, string Name, decimal Price);

public static class ProductCacheKeys
{
    public static string ById(Guid productId) => CacheKey.With("Ch_GetProductById", productId.ToString());
}

public sealed record GetProductByIdQuery(Guid ProductId) : CacheQuery<GetProductByIdQuery, ProductDto>
{
    public override string CacheKey(GetProductByIdQuery request) => ProductCacheKeys.ById(request.ProductId);

    public override TimeSpan? AbsoluteExpirationRelativeToNow => TimeSpan.FromMinutes(10);

    public override TimeSpan? AbsoluteLocalCacheExpirationRelativeToNow => TimeSpan.FromMinutes(1);
}
```

The key format lives in a separate static class, because inside a type that declares a `CacheKey` method the simple name `CacheKey` means the method. Keeping it in one helper also lets the command in step 4 use the same key. See [Query caching](/guide/modules/caching/query-caching).

> [!WARNING]
> Without the `CacheKey` override, every call of the same query type shares one entry. Include every value that changes the result.

## 4. Invalidate after an update

The command returns a reference type, because the invalidation behavior requires `TResponse : class`. Records cannot inherit from `InvalidateCacheRequest`, so use a class (or implement the interface on a record, see [Invalidation](/guide/modules/caching/invalidation)):

```csharp
using Squirrel.Abstractions.Commands;
using Squirrel.Caching;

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
```

Keys are removed after the handler returns.

Catalogs has a separate invalidation type for its `Unit`-returning update command. Do not copy that arrangement directly into this Squirrel example: Squirrel's invalidation behavior requires a reference-type response and detects the invalidation interface on the dispatched request. This example returns `ProductDto` and implements the contract on the command itself. Make sure invalidation occurs after the database transaction commits; otherwise a concurrent read can repopulate stale data before the commit.

## 5. Register the pipeline behaviors

`AddCustomCaching` does not register the behaviors. Add them to your `AddMediator` call:

```csharp
using Squirrel.Caching.Behaviors;

builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors =
    [
        typeof(CachingBehavior<,>),
        typeof(InvalidateCachingBehavior<,>),
    ];
});
```

Check the Mediator documentation for the order in which the array wraps the handler.

## 6. Verify

The snippets above define messages and pipeline registration, not a complete product API. Add a product repository, handlers for both messages, and endpoints that dispatch them before running these checks. See the handler examples in [Query caching](/guide/modules/caching/query-caching) and [Invalidation](/guide/modules/caching/invalidation).

1. Call `GET /products/{id}` twice. The handler runs once, the second call is served from the cache.
2. Call `PUT /products/{id}`. The entry is removed.
3. Call `GET` again. The handler runs and the cache is refilled.

Add a log line to the query handler to see when it runs.

## Variations

| Goal | Change |
| --- | --- |
| Tune lifetimes per data type | See the scenarios in [Caching configuration](/guide/modules/caching/configuration). |
| Per-tenant entries | Include the tenant id in `CacheKey`. |
| Cross-instance L1 invalidation | See [Redis pub/sub](/guide/modules/caching/redis-pubsub). |
| Azure Cache for Redis | Use [Caching Azure Redis](/guide/modules/caching-azure-redis). |

## Next steps

- [Caching configuration](/guide/modules/caching/configuration) lists every `CacheOptions` setting.
- Continue with [Store data with EF Core and PostgreSQL](/tutorials/efcore-postgres).
