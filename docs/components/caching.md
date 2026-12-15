# Squirrel.Caching

Hybrid caching (in-process plus distributed) with optional Redis, cache invalidation, and Redis pub/sub for application services.

## Install

```bash
dotnet add package Squirrel.Caching
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCustomCaching();
```

To use a named Redis connection string:

```csharp
builder.AddCustomCaching("redis");
```

`AddCustomCaching` takes these parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `redisConnectionStringName` | `null` | Name of the connection string to use for Redis. When omitted, `CacheOptions:RedisDistributedCacheOptions:ConnectionString` is used. |

The registration adds hybrid caching, the `ICacheQuery<TRequest, TResponse>` and `IInvalidateCacheRequest<TRequest, TResponse>` behaviors, and `IRedisPubSubService`.

## Configuration

`CacheOptions` is bound from the `CacheOptions` section. Every property has an environment variable equivalent using `__` between levels, for example `CacheOptions__ExpirationTimeInMinute`.

| Property | Default | Purpose |
| --- | --- | --- |
| `ExpirationTimeInMinute` | `30` | Lifetime of distributed cache entries. The registration also uses this value as the hybrid cache local expiration. |
| `LocalCacheExpirationTimeInMinute` | `5` | Local (in-process) cache lifetime. Defined in options but not applied by the registration. |
| `MaximumPayloadBytes` | `1048576` | Largest serialized value that is cached. |
| `MaximumKeyLength` | `1024` | Largest cache key accepted. |
| `SerializationType` | `Json` | Serializer used for cached values. |
| `RedisDistributedCacheOptions:ConnectionString` | none | Redis connection string used when no name is passed to `AddCustomCaching`. |
| `RedisDistributedCacheOptions:DisableHealthChecks` | `false` | Skips the Redis health check. |
| `RedisDistributedCacheOptions:DisableTracing` | `false` | Skips Redis tracing. |

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 30,
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

Use `ICacheQuery<TRequest, TResponse>` for cacheable queries and `IInvalidateCacheRequest<TRequest, TResponse>` when a command must invalidate related entries. Use `IRedisPubSubService` for Redis pub/sub.
