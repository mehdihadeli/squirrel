# Cache a query

This tutorial caches a query result and removes it after the underlying data changes. It assumes the host from [Build your first service](/tutorials/first-service) and a Mediator setup that dispatches your queries and commands.

## 1. Add the package and a Redis connection

```bash
dotnet add package Squirrel.Caching
```

`AddCustomCaching` always configures Redis, so a reachable Redis server is required. Set the connection string in `appsettings.json`:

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

public record GetProductByIdQuery(Guid ProductId) : CacheQuery<GetProductByIdQuery, ProductDto>
{
    public override string CacheKey(GetProductByIdQuery request) =>
        ProductCacheKeys.ById(request.ProductId);

    public override TimeSpan? AbsoluteExpirationRelativeToNow => TimeSpan.FromMinutes(10);

    public override TimeSpan? AbsoluteLocalCacheExpirationRelativeToNow => TimeSpan.FromMinutes(1);
}

public static class ProductCacheKeys
{
    public static string ById(Guid productId) => $"Ch_{nameof(GetProductByIdQuery)}:{productId}";
}
```

Keeping the key format in one helper lets the command in the next step use the same key. See [Query caching](/guide/modules/caching/query-caching).

## 4. Invalidate after an update

Derive the command from `InvalidateCacheRequest` and return the key the query stores under:

```csharp
using Squirrel.Caching;

public record UpdateProductCommand(Guid ProductId, string Name)
    : InvalidateCacheRequest<UpdateProductCommand, ProductDto>
{
    public override IEnumerable<string> CacheKeys(UpdateProductCommand request)
    {
        yield return ProductCacheKeys.ById(request.ProductId);
    }
}
```

Keys are removed only after the handler returns. See [Invalidation](/guide/modules/caching/invalidation).

## 5. Register the pipeline behaviors

`AddCustomCaching` does not register `CachingBehavior` and `InvalidateCachingBehavior`. Register them as open generics in your Mediator pipeline, following the documentation of the Mediator version you use, then confirm a second call to the query returns the cached value.

## Next steps

- [Caching configuration](/guide/modules/caching/configuration) lists every `CacheOptions` setting.
- Continue with [Handle events locally](/tutorials/local-messaging).
