---
title: Caching with Azure Cache for Redis
description: Status of the Squirrel.Caching.AzureRedis package and how to run Squirrel caching against Azure Cache for Redis today, with local, Aspire and production configurations.
---

# Caching with Azure Cache for Redis

`Squirrel.Caching.AzureRedis` is the package reserved for Azure Cache for Redis support. It contains no source files and no public API yet: its project file only references the Aspire packages `Aspire.Hosting.Azure.Redis` and `Aspire.StackExchange.Redis` and the `Squirrel.Core` project. Azure Cache for Redis works today through [Squirrel.Caching](/guide/modules/caching) using a normal Redis connection string. This page shows how.

## At a glance

- **Package:** `Squirrel.Caching.AzureRedis` (no code yet; do not install it for functionality)
- **Works today with:** `Squirrel.Caching` and the `CacheOptions` section
- **Registration:** `builder.AddCustomCaching(...)` plus `AddStackExchangeRedisCache(...)` for a shared L2 cache
- **Related:** [Caching configuration](/guide/modules/caching/configuration), [Redis pub/sub](/guide/modules/caching/redis-pubsub), [Aspire integrations](/guide/modules/aspire-integrations)

## What is the package for

| Question | Answer |
| --- | --- |
| Does it register services? | No. There is no extension method to call. |
| Does it have options? | No. |
| Why does it exist? | It reserves the package id and brings the Aspire Azure Redis packages for a future integration. |
| What should I use meanwhile? | `Squirrel.Caching` with the Azure connection string. |

> [!NOTE]
> Treat the package as a placeholder. Its public surface will change when the integration is written, so do not depend on anything from it.

## How the pieces fit

```mermaid
flowchart LR
    App[Your service] --> HC[HybridCache<br/>L1 memory]
    HC -->|if IDistributedCache registered| L2[(Azure Cache for Redis)]
    App --> PS[Pub/sub and distributed lock<br/>IConnectionMultiplexer]
    PS --> L2
```

`AddCustomCaching` creates the `IConnectionMultiplexer` that pub/sub and the distributed lock use. It does not register an `IDistributedCache`, so for a shared L2 you register the StackExchange Redis cache yourself (see [Caching](/guide/modules/caching)).

## Azure connection string

Azure Cache for Redis exposes TLS on port 6380 and an access key. The StackExchange.Redis format is:

```text
<name>.redis.cache.windows.net:6380,password=<access-key>,ssl=True,abortConnect=False
```

| Part | Meaning |
| --- | --- |
| `<name>.redis.cache.windows.net:6380` | Host and TLS port of your cache. |
| `password` | Access key from the Azure portal. Keep it in a secret store. |
| `ssl=True` | Required for port 6380. |
| `abortConnect=False` | Keeps retrying instead of failing the first connect. |

> [!WARNING]
> Squirrel builds the multiplexer with `ConnectionMultiplexer.Connect` from the connection string. Password-less access with Microsoft Entra ID tokens is not wired by Squirrel, so you use an access key unless you register the multiplexer yourself.

## Usage scenarios

### 1. Local development with a Redis container

```json
{
  "CacheOptions": {
    "RedisDistributedCacheOptions": {
      "ConnectionString": "localhost:6379"
    }
  }
}
```

```csharp
builder.AddCustomCaching();
```

Why this configuration: no Azure resources are needed while developing. The same code runs in production with a different connection string.

### 2. Azure Cache for Redis with a shared L2

```csharp
using Squirrel.Caching.Extensions;

builder.AddCustomCaching();

builder.Services.AddStackExchangeRedisCache(options =>
{
    options.Configuration = builder.Configuration["CacheOptions:RedisDistributedCacheOptions:ConnectionString"];
    options.InstanceName = "orders:";
});
```

```bash
CacheOptions__RedisDistributedCacheOptions__ConnectionString=my-cache.redis.cache.windows.net:6380,password=<access-key>,ssl=True,abortConnect=False
CacheOptions__ExpirationTimeInMinute=30
CacheOptions__LocalCacheExpirationTimeInMinute=2
```

Why this configuration: all instances share cached values and survive restarts. The short local lifetime limits how long an instance serves a value that another instance replaced. Store the key as an environment variable or in a secret store, such as an App Service setting or a Key Vault reference.

### 3. Aspire: container locally, Azure in publish

Squirrel's `AddAspireRedis` can reference an existing server in publish mode:

```csharp
// AppHost
var redis = builder.AddAspireRedis(
    "redis",
    useExistingServerInstance: true,   // in publish mode: AddConnectionString("redis")
    persistenceEnabled: true);

builder.AddProject<Projects.Orders>("orders").WithReference(redis);
```

```csharp
// Service
builder.AddCustomCaching("redis");
```

In run mode the AppHost starts a `redis-stack` container. In publish mode, with `useExistingServerInstance: true`, it adds a plain connection string named `redis`, which you supply as `ConnectionStrings__redis` (the Azure connection string above). With a connection name, Aspire's client owns the multiplexer, health check and tracing. See [Aspire integrations](/guide/modules/aspire-integrations).

Why this configuration: the same service code points at a container during development and at Azure Cache for Redis in production, with no code changes.

### 4. Disable health check or tracing

```json
{
  "CacheOptions": {
    "RedisDistributedCacheOptions": {
      "ConnectionString": "my-cache.redis.cache.windows.net:6380,password=<access-key>,ssl=True,abortConnect=False",
      "DisableHealthChecks": true,
      "DisableTracing": true
    }
  }
}
```

Why this configuration: use it when you register your own Redis health check or you export telemetry another way. These flags apply only to the connection-string path, not to `AddCustomCaching("name")`.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `InvalidOperationException` about the connection string | `CacheOptions:RedisDistributedCacheOptions:ConnectionString` is empty and no connection name has a value. |
| Connection timeouts to Azure | Port 6380 with `ssl=True` is required. Check the firewall and private endpoint rules of the cache. |
| Values are not shared across instances | No `IDistributedCache` is registered. Add `AddStackExchangeRedisCache`. |
| `NOAUTH` or authentication errors | Wrong or rotated access key. |

## Next steps

- [Caching](/guide/modules/caching) for the module overview.
- [Caching configuration](/guide/modules/caching/configuration) for every option.
- [Redis pub/sub](/guide/modules/caching/redis-pubsub) for cross-instance invalidation.
- [Aspire integrations](/guide/modules/aspire-integrations) for AppHost helpers.
