---
title: Redis pub/sub
description: Publish and subscribe to typed Redis messages and take distributed locks with IRedisPubSubService and IDistributedLockProvider from Squirrel.Caching.
---

# Redis pub/sub

`Squirrel.Caching` registers a small Redis messaging service, `Squirrel.Abstractions.Caching.IRedisPubSubService` (implemented by `Squirrel.Caching.RedisPubSubService`), and a Redis based `Medallion.Threading.IDistributedLockProvider`. Both use the Redis connection that `AddCustomCaching` creates.

At a glance:

- Package: `Squirrel.Caching`
- Namespaces: `Squirrel.Caching`, `Squirrel.Abstractions.Caching`, `Medallion.Threading`
- Install: `dotnet add package Squirrel.Caching`
- Registration: `builder.AddCustomCaching()` (both services are singletons)
- Key types: `IRedisPubSubService`, `RedisPubSubService`, `RedisPubSubExtensions`, `IDistributedLockProvider`

## Redis pub/sub semantics

Redis channels are a broadcast mechanism, not a queue.

- A message goes to every subscriber connected at the moment of publishing. Each instance that subscribed receives its own copy.
- Messages are not stored. An instance that is offline, restarting or not yet subscribed never sees them.
- Delivery is at most once, with no acknowledgement, retry or dead-letter handling.

Use pub/sub for notifications that can be lost safely (cache invalidation, "configuration changed", refresh hints). For work that must not be lost, use a durable broker, for example through the [Wolverine integration](/guide/modules/wolverine).

```mermaid
flowchart LR
    P["Instance A: PublishAsync"] --> R["Redis channel"]
    R --> S1["Instance A: handler"]
    R --> S2["Instance B: handler"]
    R --> S3["Instance C: handler"]
```

## The service

`IRedisPubSubService` has two publish and three subscribe methods:

| Method | Channel | Handler |
| --- | --- | --- |
| `PublishAsync<T>(string channelName, T message)` | Explicit | none |
| `PublishAsync<T>(T message)` | Derived from `T` | none |
| `SubscribeAsync<T>(string channelName, Func<string, T, Task> handler)` | Explicit | Receives the channel name and the message. |
| `SubscribeAsync<T>(Func<string, T, Task> handler)` | Derived from `T` | Receives the channel name and the message. |
| `SubscribeWithChannelAsync<T>(Func<string, T, Task> handler)` | Derived from `T` | Identical to the previous overload (both call the same extension). |

Inject it where you need it:

```csharp
using Squirrel.Abstractions.Caching;

public sealed record ProductPriceChanged(Guid ProductId, decimal NewPrice);

public sealed class PriceNotifier(IRedisPubSubService pubSub)
{
    public Task NotifyAsync(Guid productId, decimal newPrice) =>
        pubSub.PublishAsync(new ProductPriceChanged(productId, newPrice));
}
```

### Channel names

When you do not pass a channel, the name is the type name converted with Humanizer's `Underscore()` plus `_channel`:

| Type | Channel |
| --- | --- |
| `ProductPriceChanged` | `product_price_changed_channel` |
| `CacheKeyInvalidated` | `cache_key_invalidated_channel` |

Only `typeof(T).Name` is used, so two types with the same name in different namespaces share a channel. Pass an explicit channel name when that matters, or when other systems publish to the channel.

### Message format

Publishing serializes the message with Newtonsoft.Json using camelCase property names. Subscribing deserializes with the default `JsonConvert.DeserializeObject<T>`. This is independent of `CacheOptions.SerializationType`, which only affects `HybridCache`. Message types need to be serializable by Newtonsoft.Json: public properties or a constructor whose parameter names match them.

## Subscribing

`SubscribeAsync` registers a handler on the multiplexer's subscriber and returns once the subscription exists. Subscribe once at startup, from a hosted service:

```csharp
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Squirrel.Abstractions.Caching;

public sealed class PriceChangeListener(
    IRedisPubSubService pubSub,
    ILogger<PriceChangeListener> logger,
    IPriceCache priceCache
) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        pubSub.SubscribeAsync<ProductPriceChanged>(
            async (channel, message) =>
            {
                try
                {
                    await priceCache.RefreshAsync(message.ProductId, message.NewPrice);
                }
                catch (Exception exception)
                {
                    logger.LogError(exception, "Could not process {Channel}", channel);
                }
            }
        );
}
```

```csharp
builder.Services.AddHostedService<PriceChangeListener>();
```

Things to know:

- There is no unsubscribe method. A subscription lasts as long as the Redis connection.
- Calling `SubscribeAsync` twice for the same channel adds a second handler, so every message is processed twice. Subscribe in one place.
- The service adds no error handling around the handler. Catch exceptions inside it, as above.
- The publisher's own instance receives its messages too, if it subscribed to the channel.

## Publishing inside a Redis transaction

`RedisPubSubExtensions` also extends `StackExchange.Redis.IDatabase` and `ITransaction` with `PublishMessage` and `SubscribeMessage`. The `ITransaction` overloads queue a publish together with other Redis commands.

```csharp
using Squirrel.Caching;
using StackExchange.Redis;

var database = multiplexer.GetDatabase();
var transaction = database.CreateTransaction();

var counter = transaction.StringIncrementAsync("price-changes");
var published = transaction.PublishMessage(new ProductPriceChanged(productId, 49m));

await transaction.ExecuteAsync();
await Task.WhenAll(counter, published);
```

> [!WARNING]
> Commands queued on a Redis transaction complete only when `ExecuteAsync` runs. Do not await `PublishMessage` on an `ITransaction` before `ExecuteAsync`, or the call waits for a transaction that never executes. Keep the task, execute the transaction, then await.

## Broadcasting invalidation

`InvalidateCachingBehavior` removes keys in the local instance and in L2 only. To clear the L1 caches of other instances immediately, publish the key and let every instance remove it. This pattern is not built in; you wire it in the application.

```csharp
public sealed record CacheKeyInvalidated(string Key);

public sealed class CacheInvalidationPublisher(IRedisPubSubService pubSub)
{
    public Task PublishAsync(string key) => pubSub.PublishAsync(new CacheKeyInvalidated(key));
}

public sealed class CacheInvalidationListener(IRedisPubSubService pubSub, ICacheService cache) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        pubSub.SubscribeAsync<CacheKeyInvalidated>(async (_, message) => await cache.RemoveAsync(message.Key));
}
```

Call `CacheInvalidationPublisher.PublishAsync` from the command handler (or from a domain event handler) after the data is committed. See [Invalidation](/guide/modules/caching/invalidation#several-instances) for why this is needed. Because messages can be lost, keep a moderate `LocalCacheExpirationTimeInMinute` as a fallback.

## Distributed locks

`AddCustomCaching` registers `IDistributedLockProvider` as a `RedisDistributedSynchronizationProvider` over the default database (`multiplexer.GetDatabase()`). Use it to make sure only one instance runs a section at a time.

```csharp
using Medallion.Threading;

public sealed class NightlyReportJob(IDistributedLockProvider locks, IReportService reports)
{
    public async Task RunAsync(CancellationToken cancellationToken)
    {
        var distributedLock = locks.CreateLock("nightly-report");

        await using var handle = await distributedLock.TryAcquireAsync(TimeSpan.Zero, cancellationToken);
        if (handle is null)
        {
            return; // another instance holds the lock
        }

        await reports.BuildAsync(cancellationToken);
    }
}
```

| Call | Result |
| --- | --- |
| `TryAcquireAsync(timeout)` | Returns a handle, or `null` when the lock is not acquired within the timeout. |
| `AcquireAsync(timeout)` | Returns a handle, or throws `TimeoutException`. |

Disposing the handle releases the lock. The lock is held in Redis, so a crashed instance loses it after the Medallion lease expires. Lock names are strings, so build them from the resource, for example `report-{tenant}`.

## Requirements and limits

- Both services need the `IConnectionMultiplexer` that `AddCustomCaching` registers. Without the call, resolving them fails.
- Pub/sub and locks work against the Redis server directly, and do not depend on `IDistributedCache`.
- The service uses `GetDatabase()` only to reach the subscriber, so the database number does not affect channels. Locks use database 0 unless the connection string selects another default database.
- Aspire named connections (`AddCustomCaching("redis")`) work the same way. See [Caching](/guide/modules/caching).

## Testing

Run a real Redis for integration tests, for example with Testcontainers, and pass its connection string to the host through `CacheOptions__RedisDistributedCacheOptions__ConnectionString`. For unit tests, depend on `IRedisPubSubService` and replace it with a fake that records published messages:

```csharp
public sealed class RecordingPubSub : IRedisPubSubService
{
    public List<object> Published { get; } = [];

    public Task PublishAsync<T>(string channelName, T message)
    {
        Published.Add(message!);
        return Task.CompletedTask;
    }

    public Task PublishAsync<T>(T message) => PublishAsync("default", message);

    public Task SubscribeAsync<T>(string channelName, Func<string, T, Task> handler) => Task.CompletedTask;

    public Task SubscribeAsync<T>(Func<string, T, Task> handler) => Task.CompletedTask;

    public Task SubscribeWithChannelAsync<T>(Func<string, T, Task> handler) => Task.CompletedTask;
}
```

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Messages are never received | The subscriber started after the publish, the channel names differ (check `Underscore()` naming), or the two services use different Redis servers or databases. |
| Handler runs twice | `SubscribeAsync` was called twice, or two hosted services subscribe to the same channel. |
| Message arrives with default values | The type cannot be deserialized by Newtonsoft.Json (private setters, no matching constructor). |
| Publish inside a transaction hangs | `PublishMessage` was awaited before `ExecuteAsync`. |
| Missed messages after a restart | Expected. Pub/sub is not durable. |
| Two instances run the same job | They use different lock names, or `TryAcquireAsync` returned `null` and the result was ignored. |

## Usage scenarios

### Cache invalidation across replicas

Three replicas cache products in L1 and must drop an entry as soon as any replica updates it.

```json
{
  "CacheOptions": {
    "LocalCacheExpirationTimeInMinute": 5,
    "RedisDistributedCacheOptions": { "ConnectionString": "redis:6379" }
  }
}
```

```bash
CacheOptions__LocalCacheExpirationTimeInMinute=5
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis:6379
```

Why this configuration: `CacheInvalidationListener` handles the fast path, and the 5 minute local expiry limits the damage when a replica misses a message.

### Refreshing in-memory state

Every instance keeps a feature flag snapshot in memory and reloads it when an administrator changes it.

```csharp
await pubSub.PublishAsync("feature_flags_changed", new FeatureFlagsChanged(version));
await pubSub.SubscribeAsync<FeatureFlagsChanged>("feature_flags_changed", (_, _) => flags.ReloadAsync());
```

```bash
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis:6379
```

Why this configuration: an explicit channel name keeps the channel stable if the message type is renamed, and the snapshot is reloaded from its source on startup, so a missed message only delays the refresh.

### Per-tenant channels

Tenants must not receive each other's notifications.

```csharp
await pubSub.PublishAsync($"tenant_{tenantId}_orders", new OrderPlaced(orderId));
await pubSub.SubscribeAsync<OrderPlaced>($"tenant_{tenantId}_orders", (_, message) => handler.HandleAsync(message));
```

```bash
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis:6379
```

Why this configuration: the derived channel name is the same for all tenants. Building the channel name from the tenant id gives each tenant an isolated channel.

### Running a job on one instance

A scheduled job runs on every replica but must execute only once per schedule.

```csharp
var distributedLock = locks.CreateLock($"report-{DateTime.UtcNow:yyyyMMdd}");
await using var handle = await distributedLock.TryAcquireAsync(TimeSpan.Zero, cancellationToken);
```

```bash
CacheOptions__RedisDistributedCacheOptions__ConnectionString=redis:6379
```

Why this configuration: the lock name includes the date, so each day has its own lock, and a zero timeout makes losing replicas skip the work immediately.

## Next steps

- [Invalidation](/guide/modules/caching/invalidation): the command side of the broadcast pattern.
- [Caching](/guide/modules/caching): connection modes and registration.
- [Configuration](/guide/modules/caching/configuration): Redis connection and cache options.
