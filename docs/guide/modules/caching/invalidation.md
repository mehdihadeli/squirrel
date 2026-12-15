# Invalidation

Invalidation removes cache entries after a command changes data. It is applied by the invalidation behaviors, which run for requests that implement an invalidation interface.

## Types

| Type | Use for |
| --- | --- |
| `InvalidateCacheRequest<TRequest, TResponse>` | Requests returning a response |
| `InvalidateCacheRequest<TRequest>` | Requests returning `Unit` |
| `IStreamInvalidateCacheRequest<TRequest, TResponse>` | Stream requests (the behavior is `StreamInvalidateCachingBehavior`) |

Each type exposes an abstract `CacheKeys(TRequest request)` method that returns the keys to remove.

## Define an invalidating command

The command itself implements the invalidation interface, so it derives from `InvalidateCacheRequest`:

```csharp
using Squirrel.Caching;

public record UpdateProductCommand(Guid ProductId, string Name)
    : InvalidateCacheRequest<UpdateProductCommand, ProductDto>
{
    public override IEnumerable<string> CacheKeys(UpdateProductCommand request)
    {
        yield return $"Ch_{nameof(GetProductByIdQuery)}:{request.ProductId}";
    }
}
```

The command also needs its handler, as with any Mediator request.

## Keys must match

The invalidation key has to equal the key the query stores under. `Prefix` is not added automatically to the returned keys. Build keys with the same prefix and pattern used by the query's `CacheKey` method. A mismatch silently leaves stale data in the cache.

Keep the key format in one helper (for example, a static method) and call it from both the query and the invalidation type.

## Pipeline behaviors

| Behavior | Applies to |
| --- | --- |
| `InvalidateCachingBehavior<TRequest, TResponse>` | `IInvalidateCacheRequest<TRequest, TResponse>` |
| `StreamInvalidateCachingBehavior<TRequest, TResponse>` | `IStreamInvalidateCacheRequest<TRequest, TResponse>` |

For a normal request, `InvalidateCachingBehavior`:

1. Computes `CacheKeys(request)`.
2. Calls the next handler.
3. Removes each key with `ICacheService.RemoveAsync`.

Keys are removed only after the handler returns. If the handler throws, nothing is removed.

For a stream request, the keys are computed and removed for each item the handler yields, after that item is produced.

::: warning Registration
As with query caching, `AddCustomCaching` does not register these behaviors. Register them in your Mediator pipeline.
:::

## Invalidate by tags

When entries were stored with tags, remove them as a group with `ICacheService.RemoveByTagsAsync`:

```csharp
await cacheService.RemoveByTagsAsync(["products"], cancellationToken);
```

Use tags when one command affects many keys whose names you do not know in advance.

## Troubleshooting

- Stale data after an update: compare the key built by the invalidation type with the key the query stores. Log both if needed.
- Behavior not running: confirm the command implements `InvalidateCacheRequest` and that the invalidation behavior is registered in your Mediator pipeline.
