---
title: Query caching
description: Cache Mediator query and request results with CacheQuery, CacheRequest, CachingBehavior and ICacheService from the Squirrel.Caching package.
---

# Query caching

Query caching stores the response of a Mediator request under a key and returns it on later requests with the same key, without calling the handler. It is implemented by `Squirrel.Caching.Behaviors.CachingBehavior<TRequest, TResponse>` in the `Squirrel.Caching` package and activates only for requests that implement `Squirrel.Abstractions.Caching.ICacheRequest<TRequest, TResponse>`.

At a glance:

- Package: `Squirrel.Caching`
- Namespaces: `Squirrel.Caching`, `Squirrel.Caching.Behaviors`, `Squirrel.Abstractions.Caching`
- Base types: `CacheQuery<TRequest, TResponse>`, `CacheRequest<TRequest, TResponse>`, `StreamCacheRequest<TRequest, TResponse>`
- Behaviors: `CachingBehavior<TRequest, TResponse>`, `StreamCachingBehavior<TRequest, TResponse>`
- Helpers: `Squirrel.Caching.CacheKey`, `Squirrel.Abstractions.Caching.ICacheService`
- Prerequisite: `builder.AddCustomCaching()` (see [Caching](/guide/modules/caching))

## How it works

The caching behavior sits in the Mediator pipeline around the handler. For a request that implements the cache interface it asks `ICacheService.GetAsync<TResponse>` for the key produced by `CacheKey(request)`. On a hit it returns the cached response and the handler never runs. On a miss it calls the next step, stores the response with `SetAsync` using the request's two expirations, and returns it. Any other request passes through untouched.

```mermaid
flowchart TD
    A["Send request"] --> B{"Implements ICacheRequest?"}
    B -->|"no"| N["next handler"]
    B -->|"yes"| C["key = CacheKey(request)"]
    C --> D["ICacheService.GetAsync"]
    D --> E{"Value found?"}
    E -->|"yes"| R["Return cached response"]
    E -->|"no"| F["next handler"]
    F --> G["ICacheService.SetAsync with expirations"]
    G --> R2["Return response"]
```

The behavior logs at `Debug` level: `Response retrieved ... from cache` on a hit and `Caching response for ... with cache key` on a miss.

## Choosing a base type

| Type | Use for | Notes |
| --- | --- | --- |
| `CacheQuery<TRequest, TResponse>` | Queries (`IQuery<TResponse>`) | Abstract record implementing `ICacheQuery<TRequest, TResponse>`, so it is already a Mediator request. |
| `CacheRequest<TRequest, TResponse>` | Any `IRequest<TResponse>` | Abstract record. It does not implement `IRequest<TResponse>` itself; your type must also implement it. |
| `StreamCacheRequest<TRequest, TResponse>` | Stream requests (`IStreamRequest<TResponse>`) | Abstract class. Your type must also implement `IStreamRequest<TResponse>`. See [Stream requests](#stream-requests). |

All three expose the same virtual members:

| Member | Default | Purpose |
| --- | --- | --- |
| `AbsoluteExpirationRelativeToNow` | `null` | Distributed lifetime. `null` falls back to `CacheOptions.ExpirationTimeInMinute`. |
| `AbsoluteLocalCacheExpirationRelativeToNow` | `null` | In-process lifetime. `null` falls back to `CacheOptions.LocalCacheExpirationTimeInMinute`. |
| `Prefix` | `"Ch_"` | Prefix used by the default `CacheKey`. |
| `CacheKey(TRequest request)` | `Prefix` followed by `typeof(TRequest).Name` | The cache key. |

`TResponse` must be a reference type: both the cache interfaces on queries and the behaviors constrain it with `class`.

## Defining a cached query

The query record derives from `CacheQuery` and overrides `CacheKey` so each parameter combination gets its own entry.

```csharp
using Squirrel.Abstractions.Queries;
using Squirrel.Caching;

namespace Orders.Products;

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

public sealed class GetProductByIdQueryHandler(IProductRepository repository)
    : IQueryHandler<GetProductByIdQuery, ProductDto>
{
    public async ValueTask<ProductDto> Handle(GetProductByIdQuery query, CancellationToken cancellationToken)
    {
        var product = await repository.GetAsync(query.ProductId, cancellationToken);
        return new ProductDto(product.Id, product.Name, product.Price);
    }
}
```

The handler stays unaware of caching. Because the key helper lives in `ProductCacheKeys`, an invalidating command can reuse the exact same key (see [Invalidation](/guide/modules/caching/invalidation)).

> [!WARNING]
> The default `CacheKey` is `Ch_` plus the request type name and ignores the request values. If you do not override it, every call of the same query type shares one entry and returns the first cached result to everyone. Always include every value that changes the result.

> [!NOTE]
> Inside a type that declares a `CacheKey` method, the simple name `CacheKey` refers to that method and not to the static `Squirrel.Caching.CacheKey` class. That is why the key logic above lives in a separate static class. Alternatively, write `Squirrel.Caching.CacheKey.With(...)`.

## Caching a non-query request

`CacheRequest` works for any request. Implement `IRequest<TResponse>` yourself:

```csharp
public sealed record CatalogSummary(int ProductCount, decimal AveragePrice);

public sealed record GetCatalogSummaryRequest(string Region)
    : CacheRequest<GetCatalogSummaryRequest, CatalogSummary>,
        IRequest<CatalogSummary>
{
    public override string CacheKey(GetCatalogSummaryRequest request) =>
        Squirrel.Caching.CacheKey.With("Ch_CatalogSummary", request.Region);

    public override TimeSpan? AbsoluteExpirationRelativeToNow => TimeSpan.FromMinutes(30);
}
```

## Building keys

`Squirrel.Caching.CacheKey` offers two helpers:

| Call | Result |
| --- | --- |
| `CacheKey.With("Ch_GetProductById", id.ToString())` | `Ch_GetProductById-<id>`: parts joined with `-`. |
| `CacheKey.With(typeof(ProductDto), "list", "page-1")` | `ProductDto:list-page-1`: the owner type's name (via `GetCacheKey`, which prints generic types like `Page<ProductDto>`), a colon, then the parts joined with `-`. |

Key rules to follow:

1. Include every input that changes the response (identifiers, tenant, culture, page, filters).
2. Keep keys deterministic: format dates and decimals with an invariant culture.
3. Prefer identifiers over serialized objects. `MaximumKeyLength` (default 1024) is enforced, and longer keys bypass the cache.
4. Include the tenant or user in the key for data that differs per tenant or user, otherwise one tenant can read another tenant's cached response.

## Registering the behaviors

`AddCustomCaching` does not add the pipeline behaviors, because the Mediator source generator owns the pipeline of the application. Register them in `AddMediator` (Mediator 2.x):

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
    options.StreamPipelineBehaviors =
    [
        typeof(StreamCachingBehavior<,>),
        typeof(StreamInvalidateCachingBehavior<,>),
    ];
});
```

The arrays are ordered: the order in the array is the order in the pipeline. Check the Mediator documentation (https://github.com/martinothamar/Mediator) for which end wraps the handler, and decide deliberately whether authorization and validation behaviors run before the cache lookup (a cache hit then skips the handler but not those checks) or after it. Another option, when you do not use Native AOT, is to register open generics directly in the service collection:

```csharp
builder.Services.AddSingleton(typeof(IPipelineBehavior<,>), typeof(CachingBehavior<,>));
```

> [!NOTE]
> The caching behaviors declare `where TResponse : class`. Requests whose response is a value type, including `Unit` commands, cannot use them.

## Stream requests

`StreamCacheRequest` and `StreamCachingBehavior` apply the same pattern to `IStreamRequest<TResponse>`:

```csharp
public sealed class StreamTopProductsRequest(int count)
    : StreamCacheRequest<StreamTopProductsRequest, ProductDto>,
        IStreamRequest<ProductDto>
{
    public int Count { get; } = count;

    public override string CacheKey(StreamTopProductsRequest request) =>
        Squirrel.Caching.CacheKey.With("Ch_TopProducts", request.Count.ToString());
}
```

> [!WARNING]
> `StreamCachingBehavior` stores each streamed item under the same key as it is produced, so the last item overwrites earlier ones, and a cache hit returns exactly one item (the one stored). Use stream caching only for streams that yield a single item, or cache a materialized list through `CacheRequest` instead.

## Using the cache service directly

Inject `Squirrel.Abstractions.Caching.ICacheService` for caching that is not tied to a Mediator request:

```csharp
using Squirrel.Abstractions.Caching;
using Squirrel.Caching;

public sealed class ProductCatalog(ICacheService cache, IProductRepository repository)
{
    public Task<ProductDto> GetAsync(Guid id, CancellationToken cancellationToken) =>
        cache.GetOrCreateAsync(
            key: CacheKey.With("catalog-product", id.ToString()),
            factory: async ct =>
            {
                var product = await repository.GetAsync(id, ct);
                return new ProductDto(product.Id, product.Name, product.Price);
            },
            tags: ["products", $"product-{id}"],
            localExpiration: TimeSpan.FromMinutes(1),
            distributedExpiration: TimeSpan.FromMinutes(10),
            cancellationToken: cancellationToken
        );
}
```

| Method | Behavior |
| --- | --- |
| `GetAsync<T>(key)` | Returns the value or `default`. Implemented with `HybridCache.GetOrCreateAsync` and an empty factory, so it uses the `HybridCache` default entry options. |
| `GetOrCreateAsync<T>(key, factory, tags, localExpiration, distributedExpiration)` | Returns the cached value or runs `factory`. Concurrent callers in one instance share a single factory call. |
| `SetAsync<T>(key, value, tags, localExpiration, distributedExpiration)` | Stores or replaces a value. |
| `ExistsAsync(key)` | Returns true when a non-null value is found. Not a pure probe because it is implemented through `GetOrCreateAsync`. |
| `RemoveAsync(key)` | Removes one key from this instance's L1 and from L2 when one is registered. |
| `RemoveByTagsAsync(tags)` | Invalidates every entry stored with any of the tags. |

Passing `null` for an expiration selects the `CacheOptions` default (see [Configuration](/guide/modules/caching/configuration)).

### Tags

Tags group entries so you can invalidate them together. `HybridCache` implements tag removal logically: `RemoveByTagsAsync` records "ignore everything created before now for this tag", and old values remain until they expire. The `CachingBehavior` never passes tags, so entries cached by the behavior cannot be removed by tag. Use tags only with `GetOrCreateAsync` and `SetAsync` calls you make yourself.

## Testing cached requests

Construct the behavior directly and replace `ICacheService` with a fake. The delegate stands in for the handler:

```csharp
using Microsoft.Extensions.Logging.Abstractions;
using Squirrel.Abstractions.Caching;
using Squirrel.Caching.Behaviors;
using Xunit;

public sealed class InMemoryCacheService : ICacheService
{
    private readonly Dictionary<string, object?> _store = new();

    public Task<T?> GetAsync<T>(string key, CancellationToken cancellationToken = default) =>
        Task.FromResult(_store.TryGetValue(key, out var value) ? (T?)value : default);

    public Task<T> GetOrCreateAsync<T>(
        string key,
        Func<CancellationToken, ValueTask<T>> factory,
        IEnumerable<string>? tags = null,
        TimeSpan? localExpiration = null,
        TimeSpan? distributedExpiration = null,
        CancellationToken cancellationToken = default
    ) => throw new NotSupportedException();

    public Task SetAsync<T>(
        string key,
        T value,
        IEnumerable<string>? tags = null,
        TimeSpan? localExpiration = null,
        TimeSpan? distributedExpiration = null,
        CancellationToken cancellationToken = default
    )
    {
        _store[key] = value;
        return Task.CompletedTask;
    }

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken = default) =>
        Task.FromResult(_store.ContainsKey(key));

    public Task RemoveAsync(string key, CancellationToken cancellationToken = default)
    {
        _store.Remove(key);
        return Task.CompletedTask;
    }

    public Task RemoveByTagsAsync(IEnumerable<string> tags, CancellationToken cancellationToken = default) =>
        Task.CompletedTask;
}

public class CachingBehaviorTests
{
    [Fact]
    public async Task Handler_runs_once_for_two_identical_queries()
    {
        var cache = new InMemoryCacheService();
        var behavior = new CachingBehavior<GetProductByIdQuery, ProductDto>(
            NullLogger<CachingBehavior<GetProductByIdQuery, ProductDto>>.Instance,
            cache
        );
        var query = new GetProductByIdQuery(Guid.NewGuid());
        var calls = 0;

        ValueTask<ProductDto> Next(GetProductByIdQuery q, CancellationToken ct)
        {
            calls++;
            return ValueTask.FromResult(new ProductDto(q.ProductId, "Desk", 120m));
        }

        await behavior.Handle(query, CancellationToken.None, Next);
        await behavior.Handle(query, CancellationToken.None, Next);

        Assert.Equal(1, calls);
    }
}
```

For integration tests that need real Redis, start a Redis container and set `CacheOptions__RedisDistributedCacheOptions__ConnectionString` for the test host, as the shared fixture in `tests/Shared` does.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Handler runs on every call | Behaviors not registered in the Mediator pipeline, request does not derive from a cache base type, or `TResponse` is a struct. |
| Everyone sees the same result | `CacheKey` was not overridden, so all requests share `Ch_` plus the type name. |
| Result never refreshes | Expirations are `null` and defaults are long, or nothing invalidates the key. |
| `MessagePackSerializationException` on first cache write | `SerializationType` is `MessagePack` and the response type has no MessagePack attributes. |

## Usage scenarios

### Product catalog with per-entry lifetimes

Individual product pages change occasionally and are read heavily.

```json
{ "CacheOptions": { "ExpirationTimeInMinute": 30, "LocalCacheExpirationTimeInMinute": 5 } }
```

```bash
CacheOptions__ExpirationTimeInMinute=30
CacheOptions__LocalCacheExpirationTimeInMinute=5
```

`GetProductByIdQuery` above overrides both lifetimes (10 minutes distributed, 1 minute local), so the options values are used only by requests that leave them null.

Why this configuration: the defaults are a safety net, and each query states its own freshness needs next to its key.

### Tenant-aware keys in a multi-tenant API

Two tenants must never share an entry.

```csharp
public sealed record GetTenantSettingsQuery(string TenantId) : CacheQuery<GetTenantSettingsQuery, TenantSettingsDto>
{
    public override string CacheKey(GetTenantSettingsQuery request) =>
        Squirrel.Caching.CacheKey.With("Ch_TenantSettings", request.TenantId);

    public override TimeSpan? AbsoluteExpirationRelativeToNow => TimeSpan.FromHours(1);
    public override TimeSpan? AbsoluteLocalCacheExpirationRelativeToNow => TimeSpan.FromMinutes(5);
}
```

```bash
CacheOptions__MaximumKeyLength=256
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

Why this configuration: the tenant id is part of the key, and a smaller `MaximumKeyLength` makes sure tenant ids plus filters never produce oversized keys.

### Expensive aggregate computed in a service

A dashboard total costs seconds to compute, and several instances ask for it at once.

```csharp
public sealed class DashboardService(ICacheService cache, IReportRepository reports)
{
    public Task<DashboardTotals> GetAsync(CancellationToken cancellationToken) =>
        cache.GetOrCreateAsync(
            "dashboard-totals",
            async ct => await reports.ComputeTotalsAsync(ct),
            tags: ["dashboard"],
            distributedExpiration: TimeSpan.FromMinutes(2),
            cancellationToken: cancellationToken
        );
}
```

Why this configuration: `GetOrCreateAsync` collapses concurrent misses in one instance into one computation, the `dashboard` tag allows `RemoveByTagsAsync(["dashboard"])` after bulk imports, and the local lifetime falls back to `LocalCacheExpirationTimeInMinute`.

### Large result sets with MessagePack

Search results are large and read often.

```json
{ "CacheOptions": { "SerializationType": "MessagePack", "MaximumPayloadBytes": 4194304 } }
```

```bash
CacheOptions__SerializationType=MessagePack
CacheOptions__MaximumPayloadBytes=4194304
```

Why this configuration: compact binary payloads reduce Redis traffic. Every cached response type, including nested types, needs MessagePack attributes.

## Next steps

- [Invalidation](/guide/modules/caching/invalidation): remove cached entries after commands.
- [Configuration](/guide/modules/caching/configuration): lifetimes, limits and serialization.
- [Redis pub/sub](/guide/modules/caching/redis-pubsub): notify other instances about changes.
- [Caching](/guide/modules/caching): registration and Redis connection modes.
