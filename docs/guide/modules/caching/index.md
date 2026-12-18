---
title: Squirrel.Caching
description: Hybrid caching, Mediator query caching and invalidation, Redis pub/sub and a Redis distributed lock for Squirrel services, from the Squirrel.Caching package.
---

# Squirrel.Caching

`Squirrel.Caching` (namespace `Squirrel.Caching`) wraps .NET `HybridCache` behind a small `ICacheService`, adds Mediator pipeline behaviors that cache query results and invalidate entries after commands, and registers a Redis connection, a Redis pub/sub service and a Redis-backed distributed lock provider.

At a glance:

- Package: `Squirrel.Caching` (depends on `Squirrel.Core` and therefore on `Squirrel.Abstractions`).
- Namespaces: `Squirrel.Caching`, `Squirrel.Caching.Behaviors`, `Squirrel.Caching.Extensions`, `Squirrel.Caching.Serializers.MessagePack`, and the contracts in `Squirrel.Abstractions.Caching`.
- Install: `dotnet add package Squirrel.Caching`
- Registration: `IHostApplicationBuilder.AddCustomCaching(string? redisConnectionStringName = null)`
- Key types: `Squirrel.Abstractions.Caching.ICacheService`, `Squirrel.Caching.CacheService`, `Squirrel.Caching.CacheOptions`, `Squirrel.Caching.CacheQuery<TRequest, TResponse>`, `Squirrel.Caching.CacheRequest<TRequest, TResponse>`, `Squirrel.Caching.InvalidateCacheRequest<TRequest, TResponse>`, `Squirrel.Abstractions.Caching.IRedisPubSubService`.

## Why a hybrid cache

A cache in process memory (level 1, L1) is the fastest option but is private to one instance: with several instances behind a load balancer each one warms and expires its own copy. A shared cache such as Redis (level 2, L2) is consistent across instances but costs a network round trip for every read. `HybridCache`, the Microsoft.Extensions.Caching.Hybrid library that this package builds on, combines both: a read checks L1, then L2, and only then runs your factory. It also provides stampede protection, so concurrent callers in one instance that miss the same key share a single factory call.

Squirrel adds three things on top:

1. A narrow `ICacheService` contract that application code and pipeline behaviors depend on, so the cache can be faked in tests.
2. Declarative caching of Mediator requests: a query declares its key and lifetimes, and `CachingBehavior` does the rest.
3. The Redis plumbing (connection, health check, tracing, pub/sub, distributed lock) that a multi-instance service usually needs next to a cache.

```mermaid
flowchart LR
    A["Handler or service"] --> B["ICacheService (CacheService)"]
    B --> C["HybridCache"]
    C --> D["L1: in-process memory"]
    C -.->|"only when an IDistributedCache is registered"| E["L2: IDistributedCache (for example Redis)"]
    F["AddCustomCaching"] --> G["IConnectionMultiplexer"]
    G --> H["IRedisPubSubService"]
    G --> I["IDistributedLockProvider"]
```

> [!IMPORTANT]
> `AddCustomCaching` registers an `IConnectionMultiplexer` and `HybridCache`, but it does not register an `IDistributedCache`. `HybridCache` only uses a secondary cache when the application has one registered, so with this package's registration alone, cached values live in the L1 memory of each instance and are not shared through Redis. To get a real L2, add `builder.Services.AddStackExchangeRedisCache(...)` yourself (see the usage scenarios below). The pub/sub service and the distributed lock use Redis regardless.

## When to use it

Use `Squirrel.Caching` when:

- Read-heavy queries return data that tolerates seconds or minutes of staleness (product catalogs, reference data, permission lookups).
- You already use Mediator queries and commands from `Squirrel.Core` and want caching without touching handlers.
- You need Redis pub/sub or a Redis distributed lock in the same service and want one connection and one health check.

Avoid it when the data must always be read from the source of truth (balances, inventory reservations), when results are per-user and large (they fill the cache without being reused), or when you do not run Redis at all: `AddCustomCaching` always configures a Redis connection and throws at startup if it has no connection string.

## What gets registered

`AddCustomCaching` performs these steps in order:

1. Registers `CacheOptions` with `AddConfigurationOptions` from section `CacheOptions` and also binds a copy immediately, so the values are available while registering.
2. Configures Redis (see Redis connection modes below).
3. Registers `ICacheService` as `CacheService` (singleton).
4. Calls `AddHybridCache` with `MaximumPayloadBytes`, `MaximumKeyLength` and default entry options (`Expiration` and `LocalCacheExpiration` both equal `ExpirationTimeInMinute`).
5. When `SerializationType` is `MessagePack`, adds `MessagePackHybridCacheSerializerFactory` to `HybridCache`.

| Service | Lifetime | Source | Purpose |
| --- | --- | --- | --- |
| `CacheOptions` and `IOptions<CacheOptions>` | Singleton | `AddConfigurationOptions` | Bound from the `CacheOptions` section. |
| `IConnectionMultiplexer` | Singleton | Squirrel (connection string) or Aspire (`AddRedisClient`) | StackExchange.Redis connection. |
| `ICacheService` | Singleton | `CacheService` | Wrapper over `HybridCache`. |
| `HybridCache` | Singleton | `AddHybridCache` | Two-level cache. |
| `IRedisPubSubService` | Singleton | `RedisPubSubService` | JSON pub/sub on Redis channels. |
| `IDistributedLockProvider` | Singleton | `RedisDistributedSynchronizationProvider` | Medallion distributed locks on the default Redis database. |

The pipeline behaviors (`CachingBehavior`, `InvalidateCachingBehavior` and their stream versions) are not registered by this method. See [Query caching](/guide/modules/caching/query-caching).

## Install and register

```bash
dotnet add package Squirrel.Caching
```

```csharp
using Squirrel.Caching.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddCustomCaching();

var app = builder.Build();
app.Run();
```

With no argument the Redis connection string is read from `CacheOptions:RedisDistributedCacheOptions:ConnectionString`:

```json
{
  "CacheOptions": {
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

The environment variable form is `CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379`. All options, defaults and environment variables are listed in [Configuration](/guide/modules/caching/configuration).

## Redis connection modes

The optional `redisConnectionStringName` argument selects how Redis is connected:

| Argument | Behavior |
| --- | --- |
| `null`, or a name with no value in `ConnectionStrings` | Reads `CacheOptions:RedisDistributedCacheOptions:ConnectionString` and throws `InvalidOperationException` if it is null. Creates an `IConnectionMultiplexer` with `ConnectionMultiplexer.Connect` on first resolution, attaches it to the StackExchange.Redis OpenTelemetry instrumentation unless `DisableTracing` is true, and adds a health check named `StackExchange.Redis` with tag `live` unless `DisableHealthChecks` is true. |
| A name that has a value in `ConnectionStrings` | Calls Aspire's `AddRedisClient(name)`. The Aspire client owns the multiplexer, health check and tracing, so `DisableTracing` and `DisableHealthChecks` are not read. |

> [!NOTE]
> When .NET Aspire injects the connection, it arrives as the environment variable `ConnectionStrings__redis`. Aspire-specific switches such as `Aspire:StackExchange:Redis:DisableHealthChecks` configure the Aspire client. In a Squirrel AppHost, `AddAspireRedis("redis")` from `Squirrel.AspireIntegrations.Redis` creates the resource, so the service passes the same name: `builder.AddCustomCaching("redis")`.

## The cache service

`ICacheService` (namespace `Squirrel.Abstractions.Caching`) is the single entry point for manual caching:

| Member | Behavior |
| --- | --- |
| `GetAsync<T>(key)` | Returns the cached value or `default`. |
| `GetOrCreateAsync<T>(key, factory, tags, localExpiration, distributedExpiration)` | Returns the cached value or runs `factory`, stores the result and returns it. |
| `SetAsync<T>(key, value, tags, localExpiration, distributedExpiration)` | Stores a value, replacing any existing one. |
| `ExistsAsync(key)` | Returns true when a non-null value is found. |
| `RemoveAsync(key)` | Removes one key. |
| `RemoveByTagsAsync(tags)` | Invalidates all entries stored with any of the tags. |

`GetOrCreateAsync` and `SetAsync` always pass explicit `HybridCacheEntryOptions`: `LocalCacheExpiration` is the argument or `CacheOptions.LocalCacheExpirationTimeInMinute`, and `Expiration` is the argument or `CacheOptions.ExpirationTimeInMinute`. `GetAsync` and `ExistsAsync` are implemented with `HybridCache.GetOrCreateAsync` and a factory that returns `default`, so they are not pure lookups: they use the `HybridCache` default entry options and a miss runs that empty factory, which `HybridCache` may store until a later `SetAsync` overwrites it. Details and samples are in [Query caching](/guide/modules/caching/query-caching).

## Request lifecycle with caching

```mermaid
sequenceDiagram
    participant C as Caller
    participant B as CachingBehavior
    participant S as ICacheService
    participant H as Query handler
    C->>B: Send GetProductByIdQuery
    B->>S: GetAsync with CacheKey
    alt cache hit
        S-->>B: ProductDto
        B-->>C: ProductDto
    else cache miss
        S-->>B: null
        B->>H: next
        H-->>B: ProductDto
        B->>S: SetAsync with request expirations
        B-->>C: ProductDto
    end
```

## Testing

The repository's `tests/Squirrel.Caching` projects currently contain only discovery placeholders (`ProjectDiscoveryTests`), so there is no package-level test suite to learn from. The shared integration fixture in `tests/Shared` starts a Redis container with Testcontainers and injects its address through the environment variable `CacheOptions__RedisDistributedCacheOptions__ConnectionString`, which is the pattern to copy for your own integration tests. For unit tests, depend on `ICacheService` and substitute a fake, or construct the behaviors directly (see [Query caching](/guide/modules/caching/query-caching)).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `InvalidOperationException` saying `RedisDistributedCacheOptions.ConnectionString` can't be null | No connection string and no usable `ConnectionStrings` entry. Set `CacheOptions:RedisDistributedCacheOptions:ConnectionString` or pass a connection name that has a value. |
| Instances do not see each other's cached values | No `IDistributedCache` is registered, so `HybridCache` has no L2. Register one (see the scenarios below). |
| A query is never cached | The behaviors are not registered in the Mediator pipeline, or the response type is a struct (the behaviors require `TResponse : class`). |
| Health check `StackExchange.Redis` is missing | `DisableHealthChecks` is true, or the connection comes from Aspire. |
| Stale data after an update | The invalidation key differs from the query key, or another instance still holds the value in L1 until `LocalCacheExpirationTimeInMinute` passes. See [Invalidation](/guide/modules/caching/invalidation). |

## Usage scenarios

### Local development with a Redis container

Run Redis locally, keep the defaults for everything except lifetimes, and use short lifetimes so changes show up quickly.

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 1,
    "LocalCacheExpirationTimeInMinute": 0.5,
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=1
CacheOptions__LocalCacheExpirationTimeInMinute=0.5
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

```csharp
builder.AddCustomCaching();
```

Why this configuration: short expirations hide stale-data bugs during development and make manual testing of invalidation quick. The cache stays in L1 only, which is enough for a single local process.

### Production with a shared Redis L2

Several instances behind a load balancer should share cached values and survive restarts. Register the Redis `IDistributedCache` next to `AddCustomCaching`.

```csharp
using Squirrel.Caching.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddCustomCaching();

builder.Services.AddStackExchangeRedisCache(options =>
{
    options.Configuration = builder.Configuration["CacheOptions:RedisDistributedCacheOptions:ConnectionString"];
    options.InstanceName = "orders:";
});
```

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 30,
    "LocalCacheExpirationTimeInMinute": 2,
    "MaximumPayloadBytes": 524288,
    "RedisDistributedCacheOptions": {
      "ConnectionString": "my-cache.redis.cache.windows.net:6380,password=<secret>,ssl=True,abortConnect=False"
    }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=30
CacheOptions__LocalCacheExpirationTimeInMinute=2
CacheOptions__MaximumPayloadBytes=524288
CacheOptions__RedisDistributedCacheOptions__ConnectionString=my-cache.redis.cache.windows.net:6380,password=<secret>,ssl=True,abortConnect=False
```

Why this configuration: a 30-minute shared lifetime with a 2-minute local lifetime limits how long one instance can serve a value that another instance has already replaced. A smaller `MaximumPayloadBytes` stops accidental large responses from being cached. Keep the secret in a secret store or environment variable, not in `appsettings.json`. The `Squirrel.Caching.AzureRedis` package currently adds no code, so Azure Cache for Redis is configured with its connection string exactly as above (see [Squirrel.Caching.AzureRedis](/guide/modules/caching-azure-redis)).

### Aspire-hosted service

Let the AppHost own Redis and pass its connection to the service.

```csharp
// AppHost
var redis = builder.AddAspireRedis("redis");
builder.AddProject<Projects.Orders_Api>("orders-api").WithReference(redis);
```

```csharp
// Orders.Api
builder.AddCustomCaching("redis");

builder.Services.AddStackExchangeRedisCache(options =>
{
    options.Configuration = builder.Configuration.GetConnectionString("redis");
});
```

```bash
ConnectionStrings__redis=localhost:6379
```

Why this configuration: with a connection name, Aspire's `AddRedisClient` configures the multiplexer, health check and tracing, so `DisableTracing` and `DisableHealthChecks` are ignored. `CacheOptions` still controls lifetimes and limits.

### Redis in a locked-down environment with tracing and health checks off

A platform team might export Redis telemetry and probe health elsewhere.

```json
{
  "CacheOptions": {
    "SerializationType": "MessagePack",
    "RedisDistributedCacheOptions": {
      "ConnectionString": "redis.internal:6379",
      "DisableHealthChecks": true,
      "DisableTracing": true
    }
  }
}
```

```bash
CacheOptions__SerializationType=MessagePack
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis.internal:6379
CacheOptions__RedisDistributedCacheOptions__DisableHealthChecks=true
CacheOptions__RedisDistributedCacheOptions__DisableTracing=true
```

Why this configuration: it removes the OpenTelemetry StackExchange.Redis instrumentation and the `StackExchange.Redis` readiness check, and switches cached values to MessagePack. All cached types then need MessagePack annotations (see [Configuration](/guide/modules/caching/configuration)).

## Next steps

- [Configuration](/guide/modules/caching/configuration): every option, defaults, environment variables and serialization.
- [Query caching](/guide/modules/caching/query-caching): `CacheQuery`, cache keys, behavior registration and `ICacheService` usage.
- [Invalidation](/guide/modules/caching/invalidation): remove entries after commands and keep multiple instances consistent.
- [Redis pub/sub](/guide/modules/caching/redis-pubsub): publish and subscribe to messages and use the distributed lock.
