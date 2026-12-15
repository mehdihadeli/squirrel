# Redis pub/sub

`IRedisPubSubService` publishes and subscribes to JSON messages on Redis channels. Use it to notify other application instances, for example to clear local state after a change.

## Interface

| Method | Channel |
| --- | --- |
| `PublishAsync<T>(channelName, message)` | The given channel. |
| `PublishAsync<T>(message)` | The default channel for `T`. |
| `SubscribeAsync<T>(channelName, handler)` | The given channel. |
| `SubscribeAsync<T>(handler)` | The default channel for `T`. |
| `SubscribeWithChannelAsync<T>(handler)` | The default channel for `T`. |

Handlers have the signature `Func<string, T, Task>`, which receives the channel name and the deserialized message.

## Default channel names

When no channel is given, the channel name is the type name converted to snake case, with `_channel` appended:

| Type | Channel |
| --- | --- |
| `ProductUpdated` | `product_updated_channel` |
| `OrderCreatedEvent` | `order_created_event_channel` |

## Example

```csharp
public record ProductUpdated(Guid ProductId, string Name);

public class ProductUpdatedNotifier(IRedisPubSubService pubSub)
{
    public Task NotifyAsync(Guid productId, string name) =>
        pubSub.PublishAsync(new ProductUpdated(productId, name));
}

// At startup, after the host is built
await pubSub.SubscribeAsync<ProductUpdated>(async (channel, message) =>
{
    // Clear local state for message.ProductId here.
});
```

## Message format

Messages are serialized with Newtonsoft.Json using camelCase property names. Subscribers deserialize with the default Newtonsoft.Json settings, so keep the publisher and subscriber on the same message type.

The `CacheOptions:SerializationType` setting does not change pub/sub serialization.

::: warning Subscriptions
The service does not expose an unsubscribe method. Subscribe once during startup. Subscribing again for the same channel adds another handler.
:::

## Related

- [Configuration](/guide/modules/caching/configuration): Redis connection and tracing options.
- [Invalidation](/guide/modules/caching/invalidation): remove cached entries after changes.
