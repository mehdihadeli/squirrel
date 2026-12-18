---
title: Caching configuration
description: Every CacheOptions setting of Squirrel.Caching with types, defaults, environment variables, expiration rules, serialization and usage scenarios.
---

# Caching configuration

`Squirrel.Caching.CacheOptions` is the options class of the `Squirrel.Caching` package. `AddCustomCaching` binds it from the `CacheOptions` configuration section and uses it for `HybridCache` limits, default lifetimes, the serializer choice and the Redis connection.

At a glance:

- Package: `Squirrel.Caching`
- Namespace: `Squirrel.Caching` (`CacheOptions`, `RedisDistributedCacheOptions`), `Squirrel.Abstractions.Caching` (`CacheSerializationType`)
- Configuration section: `CacheOptions`
- Registered by: `builder.AddCustomCaching()` (see [Caching](/guide/modules/caching))
- Environment variables: every key, with `__` between levels, for example `CacheOptions__RedisDistributedCacheOptions__ConnectionString`

## How the options are read

`AddCustomCaching` reads the options twice. It registers `CacheOptions` through `AddConfigurationOptions<CacheOptions>("CacheOptions")`, so `IOptions<CacheOptions>` and a singleton `CacheOptions` are available through dependency injection (`CacheService` takes `IOptions<CacheOptions>`). It also binds a separate instance with `BindOptions` immediately, to configure `HybridCache` (`MaximumPayloadBytes`, `MaximumKeyLength`, default entry options, serializer) and Redis while the service collection is still being built.

Consequences:

- Values must be present in configuration before `AddCustomCaching` is called. Configuration providers added after that call are not seen by the immediate bind.
- `MaximumPayloadBytes`, `MaximumKeyLength`, `SerializationType` and the Redis options are applied once at startup. Changing them requires a restart.
- Missing keys keep the defaults below, because the class initializers supply them.

## Settings reference

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `ExpirationTimeInMinute` | `double` | `30` | Distributed lifetime applied by `CacheService` when a call passes no `distributedExpiration`. Also used for both `Expiration` and `LocalCacheExpiration` of the `HybridCache` default entry options. |
| `LocalCacheExpirationTimeInMinute` | `double` | `5` | In-process lifetime applied by `CacheService` when a call passes no `localExpiration`. |
| `MaximumPayloadBytes` | `long` | `1048576` (1 MB) | Largest serialized value `HybridCache` stores. Larger values are logged and not cached. |
| `MaximumKeyLength` | `int` | `1024` | Longest cache key `HybridCache` accepts. Longer keys bypass the cache. |
| `SerializationType` | `CacheSerializationType` | `Json` | `Json` keeps the default `HybridCache` serializer (`System.Text.Json`). `MessagePack` registers `MessagePackHybridCacheSerializerFactory`. |
| `RedisDistributedCacheOptions` | `RedisDistributedCacheOptions` | new instance | Redis connection settings (below). |
| `DefaultCachePrefix` | `string` | `Ch_` | Declared but not read by any code in the package. |

`RedisDistributedCacheOptions` properties:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `ConnectionString` | `string` | `null` | StackExchange.Redis connection string. Required when no connection name is passed to `AddCustomCaching` (or the name has no value). Registration throws `InvalidOperationException` when it is null. |
| `DisableHealthChecks` | `bool` | `false` | Skips the `StackExchange.Redis` health check (tag `live`). |
| `DisableTracing` | `bool` | `false` | Skips the OpenTelemetry StackExchange.Redis instrumentation. |

> [!WARNING]
> `DefaultCachePrefix` and the separate `Squirrel.Caching.RedisOptions` class (`Host`, `Port`) exist in the source, but nothing reads them. Setting them has no effect. The key prefix comes from the `Prefix` property of each cache request type (see [Query caching](/guide/modules/caching/query-caching)).

> [!NOTE]
> `DisableHealthChecks` and `DisableTracing` apply only when the connection is built from `ConnectionString`. When `AddCustomCaching("name")` finds a value in `ConnectionStrings`, Aspire's `AddRedisClient` configures those aspects instead.

## Minimal configuration

Only the Redis connection string has no usable default:

```json
{
  "CacheOptions": {
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

```bash
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

## All options

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 30,
    "LocalCacheExpirationTimeInMinute": 5,
    "MaximumPayloadBytes": 1048576,
    "MaximumKeyLength": 1024,
    "SerializationType": "Json",
    "DefaultCachePrefix": "Ch_",
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379",
      "DisableHealthChecks": false,
      "DisableTracing": false
    }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=30
CacheOptions__LocalCacheExpirationTimeInMinute=5
CacheOptions__MaximumPayloadBytes=1048576
CacheOptions__MaximumKeyLength=1024
CacheOptions__SerializationType=Json
CacheOptions__DefaultCachePrefix=Ch_
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
CacheOptions__RedisDistributedCacheOptions__DisableHealthChecks=false
CacheOptions__RedisDistributedCacheOptions__DisableTracing=false
```

`DefaultCachePrefix` is included only for completeness; it has no effect.

## Expiration rules

There are two lifetimes per entry:

- Local expiration: how long this instance keeps the value in its in-process (L1) cache.
- Distributed expiration: how long the value stays in the secondary (L2) cache, when an `IDistributedCache` is registered.

```mermaid
flowchart TD
    A["Caller or cache request supplies a lifetime?"] -->|"yes"| B["Use the supplied value"]
    A -->|"no (null)"| C["CacheService uses CacheOptions default"]
    C --> D["Local: LocalCacheExpirationTimeInMinute"]
    C --> E["Distributed: ExpirationTimeInMinute"]
```

The sources of a lifetime, in order:

1. The argument of `ICacheService.GetOrCreateAsync` or `SetAsync`, or the `AbsoluteLocalCacheExpirationRelativeToNow` and `AbsoluteExpirationRelativeToNow` properties of a cache request (null by default).
2. The `CacheService` fallback: `LocalCacheExpirationTimeInMinute` for L1 and `ExpirationTimeInMinute` for L2.

The `HybridCache` default entry options (both lifetimes equal to `ExpirationTimeInMinute`) are used only by calls that do not go through `CacheService.GetOrCreateAsync` or `SetAsync`: that includes `CacheService.GetAsync` and `ExistsAsync`, and any code that injects `HybridCache` directly.

> [!TIP]
> Keep the local lifetime much shorter than the distributed lifetime. It bounds the window in which another instance can serve a value that was invalidated elsewhere, because `RemoveAsync` only reaches the local memory of the instance that calls it (see [Invalidation](/guide/modules/caching/invalidation)).

## Serialization

`SerializationType` is the `Squirrel.Abstractions.Caching.CacheSerializationType` enum:

| Value | Meaning |
| --- | --- |
| `Json` (0) | No Squirrel serializer is added. `HybridCache` handles `string` and `byte[]` itself and uses `System.Text.Json` for other types. |
| `MessagePack` (1) | Adds `Squirrel.Caching.Serializers.MessagePack.MessagePackHybridCacheSerializerFactory`. Its `TryCreateSerializer` returns a `MessagePackHybridCacheSerializer<T>` for every type. |

The MessagePack serializer uses `MessagePackSerializer.DefaultOptions`. With those options, MessagePack needs annotated types:

```csharp
using MessagePack;

[MessagePackObject]
public sealed class ProductDto
{
    [Key(0)] public Guid Id { get; init; }
    [Key(1)] public string Name { get; init; } = string.Empty;
    [Key(2)] public decimal Price { get; init; }
}
```

> [!CAUTION]
> The factory claims every type, including types without MessagePack attributes. Serializing such a type throws at runtime, not at startup. Annotate every cached response type before switching to `MessagePack`, or stay on `Json`.

Serialization settings affect only values stored through `HybridCache`. Redis pub/sub messages always use Newtonsoft.Json with camelCase names (see [Redis pub/sub](/guide/modules/caching/redis-pubsub)).

## Limits

- A value above `MaximumPayloadBytes` is not cached. `HybridCache` logs the attempt and returns the value from the factory.
- A key above `MaximumKeyLength` bypasses the cache. Keep keys short and build them from identifiers, not from whole serialized objects.

## Environment variables and configuration sources

`CacheOptions` follows the standard .NET configuration rules, so the same value can come from `appsettings.json`, `appsettings.{Environment}.json`, user secrets, environment variables or a secret store. Environment variables use `__` for each level, for example:

| Configuration key | Environment variable |
| --- | --- |
| `CacheOptions:ExpirationTimeInMinute` | `CacheOptions__ExpirationTimeInMinute` |
| `CacheOptions:SerializationType` | `CacheOptions__SerializationType` |
| `CacheOptions:RedisDistributedCacheOptions:ConnectionString` | `CacheOptions__RedisDistributedCacheOptions__ConnectionString` |
| `ConnectionStrings:redis` (Aspire connection name) | `ConnectionStrings__redis` |

Enum values are bound by name, so `CacheOptions__SerializationType=MessagePack` works.

## Usage scenarios

### Reference data with long lifetimes

Country lists and feature catalogs change rarely and are read constantly.

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 720,
    "LocalCacheExpirationTimeInMinute": 60,
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=720
CacheOptions__LocalCacheExpirationTimeInMinute=60
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

Why this configuration: 12 hours in L2 and 1 hour in L1 cut database reads to near zero. Accept up to one hour of staleness per instance, or invalidate explicitly after changes.

### Fast-changing data with short lifetimes

Pricing and stock levels must stay close to the source.

```json
{
  "CacheOptions": {
    "ExpirationTimeInMinute": 2,
    "LocalCacheExpirationTimeInMinute": 0.25,
    "MaximumKeyLength": 256,
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

```bash
CacheOptions__ExpirationTimeInMinute=2
CacheOptions__LocalCacheExpirationTimeInMinute=0.25
CacheOptions__MaximumKeyLength=256
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

Why this configuration: a 15-second L1 lifetime caps inconsistency between instances, while stampede protection still collapses bursts of identical reads. A tighter `MaximumKeyLength` catches keys that accidentally embed large values.

### Large payloads with MessagePack

Cached search results are big, and serialization cost shows up in profiles.

```json
{
  "CacheOptions": {
    "SerializationType": "MessagePack",
    "MaximumPayloadBytes": 4194304,
    "ExpirationTimeInMinute": 15,
    "LocalCacheExpirationTimeInMinute": 3,
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

```bash
CacheOptions__SerializationType=MessagePack
CacheOptions__MaximumPayloadBytes=4194304
CacheOptions__ExpirationTimeInMinute=15
CacheOptions__LocalCacheExpirationTimeInMinute=3
CacheOptions__RedisDistributedCacheOptions__ConnectionString=localhost:6379
```

Why this configuration: MessagePack produces smaller binary payloads than JSON and a 4 MB limit admits large results. The trade-off is that every cached type needs `[MessagePackObject]` and `[Key]` attributes, and values in Redis are no longer human-readable.

### Aspire-injected connection with environment overrides

The platform supplies Redis and the team tunes only lifetimes.

```csharp
builder.AddCustomCaching("redis");
```

```bash
ConnectionStrings__redis=redis-host:6379
CacheOptions__ExpirationTimeInMinute=10
CacheOptions__LocalCacheExpirationTimeInMinute=1
```

Why this configuration: the `ConnectionStrings` entry makes `AddCustomCaching` use Aspire's Redis client, so `RedisDistributedCacheOptions` is not needed. Lifetimes stay configurable per environment without code changes.

## Next steps

- [Caching](/guide/modules/caching): what `AddCustomCaching` registers and the connection modes.
- [Query caching](/guide/modules/caching/query-caching): per-request lifetimes and cache keys.
- [Invalidation](/guide/modules/caching/invalidation): keep cached data correct after commands.
- [Configuration guide](/guide/configuration): how Squirrel binds options and environment variables.
