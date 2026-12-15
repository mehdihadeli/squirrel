# Squirrel.Caching

`Squirrel.Caching` provides hybrid caching (an in-process cache backed by a distributed Redis cache), query result caching and cache invalidation through Mediator pipeline behaviors, a distributed lock provider, and a Redis pub/sub service.

Use this package when you want:

- Query results cached per request, with expiration and local (in-process) expiration.
- Automatic cache invalidation after commands that change data.
- Redis pub/sub for application messages between instances.
- A distributed lock (`IDistributedLockProvider`) backed by Redis.

## What gets registered

`AddCustomCaching` registers these services:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `IConnectionMultiplexer` | Singleton | StackExchange.Redis connection, created when no Aspire connection name is used. |
| `ICacheService` (`CacheService`) | Singleton | Thin wrapper over `HybridCache` with get, get-or-create, set, exists, remove, and remove-by-tags. |
| `HybridCache` | Framework | Two-level cache (local memory and Redis). |
| `IRedisPubSubService` (`RedisPubSubService`) | Singleton | Publish and subscribe with JSON messages. |
| `IDistributedLockProvider` | Singleton | Medallion `RedisDistributedSynchronizationProvider`. |

::: warning Redis is required
`AddCustomCaching` always configures Redis. The distributed cache layer, the pub/sub service, and the distributed lock all use it. Without a reachable Redis server the services will fail at runtime.
:::

## Install

```bash
dotnet add package Squirrel.Caching
```

## Register

Register the caching services on the host builder:

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCustomCaching();
```

To read the Redis connection string from a named connection string (for example, one injected by .NET Aspire), pass its name:

```csharp
builder.AddCustomCaching("redis");
```

The `redisConnectionStringName` parameter controls how Redis is connected:

| Case | Behavior |
| --- | --- |
| `redisConnectionStringName` is `null`, or no connection string with that name exists | Uses `CacheOptions:RedisDistributedCacheOptions:ConnectionString`. Throws `InvalidOperationException` if that value is also null. A multiplexer is created with `ConnectionMultiplexer.Connect`. |
| A connection string with that name exists | Calls Aspire's `AddRedisClient(name)`. Aspire then owns the client, health check, and instrumentation settings. |

::: tip Aspire
When Aspire supplies the connection, the `RedisDistributedCacheOptions:DisableTracing` and `DisableHealthChecks` options are not applied. Use Aspire's own `Aspire:StackExchange:Redis` settings instead.
:::

## Next steps

- [Configuration](/guide/modules/caching/configuration): every `CacheOptions` setting, defaults, and environment variables.
- [Query caching](/guide/modules/caching/query-caching): cache query responses with `CacheQuery` and `CacheRequest`.
- [Invalidation](/guide/modules/caching/invalidation): remove cached entries after commands with `InvalidateCacheRequest`.
- [Redis pub/sub](/guide/modules/caching/redis-pubsub): publish and subscribe to messages.

Packages overview: [Packages](/guide/packages).
