# Caching configuration

`CacheOptions` is bound from the `CacheOptions` configuration section when `AddCustomCaching` runs.

Every setting has an environment variable equivalent. Use `__` between each nesting level, for example `CacheOptions__ExpirationTimeInMinute` or `CacheOptions__RedisDistributedCacheOptions__ConnectionString`.

## Settings

| Property | Default | Purpose |
| --- | --- | --- |
| `ExpirationTimeInMinute` | `30` | Distributed (Redis) lifetime of an entry. It is also the default `HybridCache` local expiration, so the in-process layer keeps entries for the same time unless a request overrides it. |
| `LocalCacheExpirationTimeInMinute` | `5` | Default in-process lifetime used by `CacheService` when a call does not pass `localExpiration`. |
| `MaximumPayloadBytes` | `1048576` (1 MB) | Largest serialized value `HybridCache` will cache. |
| `MaximumKeyLength` | `1024` | Largest cache key `HybridCache` accepts. |
| `SerializationType` | `Json` | `Json` uses the default `HybridCache` serializer. `MessagePack` registers the MessagePack serializer factory. |
| `RedisDistributedCacheOptions:ConnectionString` | none | StackExchange.Redis connection string, used when no connection name is passed (or the name is missing). |
| `RedisDistributedCacheOptions:DisableHealthChecks` | `false` | Skips registering the `StackExchange.Redis` health check (tag `live`). |
| `RedisDistributedCacheOptions:DisableTracing` | `false` | Skips OpenTelemetry StackExchange.Redis instrumentation. |

::: warning Unused options
`DefaultCachePrefix` and the `RedisOptions` class exist in the code but nothing reads them. Setting them has no effect. Cache key prefixes come from the `Prefix` property of each query or request type (see [Query caching](/guide/modules/caching/query-caching)).
:::

## JSON example

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 30,
    "LocalCacheExpirationTimeInMinute": 5,
    "MaximumPayloadBytes": 1048576,
    "MaximumKeyLength": 1024,
    "SerializationType": "Json",
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379",
      "DisableHealthChecks": false,
      "DisableTracing": false
    }
  }
}
```

## Environment variable example

```bash
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
CacheOptions__ExpirationTimeInMinute=30
```

## Serialization

`SerializationType` only affects values stored through `HybridCache`. Redis pub/sub messages always use Newtonsoft.Json with camelCase property names (see [Redis pub/sub](/guide/modules/caching/redis-pubsub)).

::: tip Choosing MessagePack
Use `MessagePack` when cached values are large or cached often and the types can be annotated for MessagePack. Keep `Json` for simple models, since it needs no extra attributes.
:::

## Expiration rules

Expiration is resolved in this order:

1. Values passed by the caller or by a cache request (`AbsoluteExpirationRelativeToNow`, `AbsoluteLocalCacheExpirationRelativeToNow`).
2. `CacheService` defaults from `CacheOptions` (`ExpirationTimeInMinute` for distributed, `LocalCacheExpirationTimeInMinute` for local).

Note that the `HybridCache` defaults set during registration use `ExpirationTimeInMinute` for both layers. Calls through `CacheService` that omit `localExpiration` use `LocalCacheExpirationTimeInMinute` instead.

## Limits

- Values larger than `MaximumPayloadBytes` are not cached.
- Keys longer than `MaximumKeyLength` are rejected by `HybridCache`.
