# Query caching

Query caching stores a response under a key and returns it on later requests with the same key. It is applied by the `CachingBehavior` Mediator pipeline behavior, which only acts on requests that implement a cache interface.

## Types

| Type | Use for | Expiration |
| --- | --- | --- |
| `CacheQuery<TRequest, TResponse>` | Queries (`IQuery<TResponse>`) | Virtual `AbsoluteExpirationRelativeToNow` and `AbsoluteLocalCacheExpirationRelativeToNow` |
| `CacheRequest<TRequest, TResponse>` | Any `IRequest<TResponse>` | Same as above |
| `StreamCacheRequest<TRequest, TResponse>` | Stream requests (`IStreamRequest<TResponse>`) | Same as above |

`TResponse` must be a reference type (`class`), because the pipeline behaviors require it.

## Define a cached query

The message itself must implement the cache interface, so the query record derives from `CacheQuery`:

```csharp
using Squirrel.Caching;

public record GetProductByIdQuery(Guid ProductId) : CacheQuery<GetProductByIdQuery, ProductDto>
{
    public override string CacheKey(GetProductByIdQuery request) =>
        $"{Prefix}{nameof(GetProductByIdQuery)}:{request.ProductId}";

    public override TimeSpan? AbsoluteExpirationRelativeToNow => TimeSpan.FromMinutes(10);

    public override TimeSpan? AbsoluteLocalCacheExpirationRelativeToNow => TimeSpan.FromMinutes(1);
}
```

A handler is still needed: `IQueryHandler<GetProductByIdQuery, ProductDto>` (or the Mediator handler interface your project uses).

::: warning Override the cache key
The default `CacheKey` is `Ch_{RequestTypeName}`. It ignores the request values, so every call of the same query type shares one cache entry. Always override `CacheKey` to include the parameters that change the result.
:::

## Pipeline behaviors

The caching behaviors are open generics:

| Behavior | Applies to |
| --- | --- |
| `CachingBehavior<TRequest, TResponse>` | `ICacheRequest<TRequest, TResponse>` (including `ICacheQuery`) |
| `StreamCachingBehavior<TRequest, TResponse>` | `IStreamCacheRequest<TRequest, TResponse>` |

Request types that do not implement these interfaces pass through unchanged.

For each request, `CachingBehavior`:

1. Computes the key with `CacheKey(request)`.
2. Returns the cached value when `ICacheService.GetAsync` finds one.
3. Otherwise calls the next handler and stores the response with the request's local and distributed expirations.

`StreamCachingBehavior` stores each streamed item as it is produced, under the same key. A cache hit returns one cached item.

::: warning Registration
`AddCustomCaching` does not register these behaviors. Register them as open generics in your Mediator pipeline, following the Mediator documentation for your version. Verify the behaviors run for a cached query before relying on them.
:::

## Key helpers

The static `CacheKey` class joins parts with `-`. Inside a type that has a `CacheKey` member (such as a query that overrides `CacheKey`), call it with its full name, or build the string directly:

```csharp
Squirrel.Caching.CacheKey.With("Ch_GetProductByIdQuery", productId.ToString());
// "Ch_GetProductByIdQuery-<id>"

Squirrel.Caching.CacheKey.With(typeof(ProductDto), "list", "page-1");
// prefixed with a name derived from the owner type
```

## Using the cache service directly

`ICacheService` is available for manual caching:

```csharp
public class ProductCatalog(ICacheService cache, IProductRepository repository)
{
    public Task<ProductDto> GetAsync(Guid id, CancellationToken ct) =>
        cache.GetOrCreateAsync(
            key: CacheKey.With("product", id.ToString()),
            factory: async token => await repository.GetAsync(id, token),
            localExpiration: TimeSpan.FromMinutes(1),
            distributedExpiration: TimeSpan.FromMinutes(10),
            cancellationToken: ct
        );
}
```

| Method | Behavior |
| --- | --- |
| `GetAsync<T>(key)` | Returns the cached value, or `default` when missing. |
| `GetOrCreateAsync<T>(key, factory, tags, localExpiration, distributedExpiration)` | Returns the cached value or runs `factory` and caches the result. |
| `SetAsync<T>(key, value, tags, localExpiration, distributedExpiration)` | Stores a value. |
| `ExistsAsync(key)` | Returns whether a value is present. |
| `RemoveAsync(key)` | Removes one key. |
| `RemoveByTagsAsync(tags)` | Removes every entry stored with the given tags. |

Passing `null` for an expiration uses the `CacheOptions` default (see [Configuration](/guide/modules/caching/configuration)).

## Tags

`GetOrCreateAsync` and `SetAsync` accept `tags`. Store related entries with a shared tag, then call `RemoveByTagsAsync` to invalidate them together. The invalidation behaviors do not use tags; they remove explicit keys (see [Invalidation](/guide/modules/caching/invalidation)).
