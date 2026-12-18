---
title: Serialization
description: How Squirrel serializes objects and message envelopes. The ISerializer and IMessageSerializer contracts, the default Newtonsoft JSON implementation, and the optional MemoryPack module, with known limits.
---

# Serialization

Squirrel hides serialization behind two small interfaces so that caches, outboxes and brokers can store and read payloads without knowing the format. `Squirrel.Core` registers a Newtonsoft.Json implementation by default. The `Squirrel.Serialization` package replaces it with a [MemoryPack](https://github.com/Cysharp/MemoryPack) implementation for a compact binary format.

## At a glance

- **Package:** `Squirrel.Serialization` (MemoryPack). The default JSON serializers are part of `Squirrel.CoreKit`.
- **Namespaces:** `Squirrel.Abstractions.Serialization` (contracts), `Squirrel.Core.Serialization.NewtonsoftSerializer` (default), `Squirrel.Serialization.MemoryPack`
- **Install:** `dotnet add package Squirrel.Serialization`
- **Registration:** `services.AddMemoryPackSerialization(configurator)`
- **Key types:** `ISerializer`, `IMessageSerializer`, `NewtonsoftObjectSerializer`, `NewtonsoftMessageSerializer`, `MemoryPackObjectSerializer`, `MemoryPackMessageSerializer`
- **Related:** [Core utilities (default serializer settings)](/guide/modules/core/utilities), [Messaging](/guide/modules/core/messaging)

## The two contracts

| Interface | Serializes | Members |
| --- | --- | --- |
| `ISerializer` | Any object | `ContentType`, `string Serialize(object)`, `T? Deserialize<T>(string)`, `object? Deserialize(string, Type?)` |
| `IMessageSerializer` | Message envelopes | `ContentType`, `Serialize(IMessageEnvelopeBase)`, `Serialize<T>(IMessageEnvelope<T>)`, `Deserialize(string, Type?)`, `Deserialize<T>(string)` |

Both exchange payloads as `string` and expose a `ContentType` so a consumer can tell the format.

```mermaid
flowchart LR
    A[Your type] --> S{ISerializer}
    E[MessageEnvelope of T] --> M{IMessageSerializer}
    S -->|default| N1[NewtonsoftObjectSerializer<br/>application/json]
    S -->|AddMemoryPackSerialization| P1[MemoryPackObjectSerializer<br/>binary/memorypack]
    M -->|default| N2[NewtonsoftMessageSerializer<br/>application/json]
    M -->|AddMemoryPackSerialization| P2[MemoryPackMessageSerializer<br/>binary/memorypack]
```

## Default: Newtonsoft.Json

`AddCoreServices()` registers `NewtonsoftObjectSerializer` and `NewtonsoftMessageSerializer` as transient services. Their settings come from `NewtonsoftSerializerSerializerOptions.DefaultSerializerSettings`: camel-case names, support for private setters and private parameterless constructors (so aggregates and value objects round-trip), reference loops ignored, and a `DateOnly` converter. Details are in [Core utilities](/guide/modules/core/utilities). The registration method is internal, so the default cannot be configured through `AddCoreServices()`. To change it, register your own implementation after `AddCoreServices()`.

## MemoryPack

### When to consider it

| Factor | JSON (default) | MemoryPack |
| --- | --- | --- |
| Human readable | Yes | No |
| Size and speed | Larger, slower | Smaller, faster |
| Schema evolution | Tolerant of added and removed properties | Needs attention; version-tolerant mode is limited |
| Type requirements | None | Types must be `partial` and marked `[MemoryPackable]` |
| Interop with other languages and tools | Excellent | .NET (and a few ports) |

### Install and register

```bash
dotnet add package Squirrel.Serialization
```

```csharp
using Squirrel.Serialization.MemoryPack;

builder.AddCoreServices();                  // registers the JSON defaults first
builder.Services.AddMemoryPackSerialization();
```

`AddMemoryPackSerialization` uses `Replace`, so it overrides the earlier `ISerializer` and `IMessageSerializer` registrations. Call it after `AddCoreServices()`. If you call it first, `AddCoreServices()` adds the JSON services afterwards and they become the effective ones, because `AddCoreServices` uses plain `AddTransient`. Both are registered transient.

| Parameter | Type | Purpose |
| --- | --- | --- |
| `configurator` | `Action<MemoryPackSerializerOptions>?` | Invoked with `MemoryPackSerializerOptions.Default`. |

> [!NOTE]
> `MemoryPackSerializerOptions` is MemoryPack's options record, which exposes the string encoding. If its members are init-only in your MemoryPack version, the configurator cannot change them after construction. Check the type in your version before relying on the callback.

### Marking types

```csharp
using MemoryPack;

[MemoryPackable]
public partial record OrderSnapshot(Guid Id, string Customer, decimal Total);
```

Without `[MemoryPackable]` (and `partial`), MemoryPack cannot serialize the type and throws at runtime.

### Known limitations

> [!CAUTION]
> Both MemoryPack serializers convert the binary result to a `string` with `Encoding.UTF8.GetString(bytes)` and convert back with `Encoding.UTF8.GetBytes(string)`. Binary data is not valid UTF-8 in general, so bytes that are not a valid sequence are replaced with the Unicode replacement character, and the round trip does not return the original bytes. Deserialization of such a payload fails or returns wrong data. The contract uses `string`, so this is a design limit of the current implementation. Do not rely on the MemoryPack serializers for real data until the payload is encoded losslessly (for example Base64). Test a full round trip of your own types first.

> [!WARNING]
> `MemoryPackMessageSerializer` serializes `MessageEnvelope<T>` and `MessageEnvelopeMetadata`. These types are declared in `Squirrel.Core` and `Squirrel.Abstractions` and are not marked `[MemoryPackable]` in this repository. MemoryPack throws for types it cannot generate a formatter for, so envelope serialization is expected to fail unless you register formatters for them yourself. Treat this as unverified and test it before use.

> [!NOTE]
> No code in this repository calls `ISerializer` or `IMessageSerializer` through the DI container: the Wolverine integration and the caching module use their own serialization settings. Registering MemoryPack therefore only affects code in your application (or third-party code) that injects these interfaces.

## Using the serializer in your code

```csharp
public class SnapshotStore(ISerializer serializer, IDistributedCache cache)
{
    public Task SaveAsync(OrderSnapshot snapshot, CancellationToken ct) =>
        cache.SetStringAsync($"snapshot:{snapshot.Id}", serializer.Serialize(snapshot), ct);

    public async Task<OrderSnapshot?> LoadAsync(Guid id, CancellationToken ct)
    {
        var payload = await cache.GetStringAsync($"snapshot:{id}", ct);
        return payload is null ? null : serializer.Deserialize<OrderSnapshot>(payload);
    }
}
```

Serializing a message envelope:

```csharp
public class OutboxWriter(IMessageSerializer serializer)
{
    public string ToPayload<T>(IMessageEnvelope<T> envelope) where T : class, IMessage =>
        serializer.Serialize(envelope);
}
```

Check `ContentType` before deserializing data from another system, since the value tells you whether the payload is JSON or binary:

```csharp
if (serializer.ContentType != "application/json")
    throw new NotSupportedException($"Unexpected content type {serializer.ContentType}");
```

## Writing your own serializer

Register your implementation after `AddCoreServices()`. This is also the way to change Newtonsoft settings.

```csharp
builder.AddCoreServices();

var settings = NewtonsoftSerializerSerializerOptions.CreateDefaultSerializerSettings(camelCase: false, indented: true);
builder.Services.AddTransient<ISerializer>(_ => new NewtonsoftObjectSerializer(settings));
builder.Services.AddTransient<IMessageSerializer>(_ => new NewtonsoftMessageSerializer(settings));
```

`AddTransient` appends a registration, and the last registration wins when you resolve a single service, so the line order matters.

## Usage scenarios

### 1. Keep the JSON default

```csharp
builder.AddCoreServices();
```

Why this configuration: JSON is readable in a database or a message broker UI, tolerates schema changes, and is the format other teams can consume. Pick this unless profiling shows serialization is a bottleneck.

### 2. JSON with different settings (indented, PascalCase)

```csharp
builder.AddCoreServices();

var settings = NewtonsoftSerializerSerializerOptions.CreateDefaultSerializerSettings(camelCase: false, indented: true);
builder.Services.AddTransient<ISerializer>(_ => new NewtonsoftObjectSerializer(settings));
```

Why this configuration: an integration with a system that expects PascalCase, or readable payloads while debugging. Only your own code that injects `ISerializer` is affected.

### 3. Compact binary payloads for internal caches

```csharp
builder.AddCoreServices();
builder.Services.AddMemoryPackSerialization();
```

Why this configuration: intended for internal, .NET-only payloads where size and speed matter. Read the limitations above first, and run a round-trip test of every type you store.

### 4. Different formats for different use cases

Register the default JSON serializers for the application, and create a MemoryPack serializer only where you need it:

```csharp
builder.AddCoreServices();

builder.Services.AddKeyedTransient<ISerializer>(
    "binary",
    (_, _) => new MemoryPackObjectSerializer(MemoryPackSerializerOptions.Default));

public class HotPathCache([FromKeyedServices("binary")] ISerializer serializer) { }
```

Why this configuration: JSON stays the default for everything that crosses a boundary, and only the in-process hot path uses binary.

### 5. Testing serializers

```csharp
[Fact]
public void Order_snapshot_round_trips()
{
    var serializer = new NewtonsoftObjectSerializer(NewtonsoftSerializerSerializerOptions.DefaultSerializerSettings);
    var original = new OrderSnapshot(Guid.NewGuid(), "Ada", 42m);

    var copy = serializer.Deserialize<OrderSnapshot>(serializer.Serialize(original));

    Assert.Equal(original, copy);
}
```

Run the same test with `MemoryPackObjectSerializer` before enabling MemoryPack, and include a type with non-ASCII strings and large numbers to catch the encoding issue.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `MemoryPackSerializationException` about a missing formatter | The type is not `[MemoryPackable]` or not `partial`. |
| Garbage or failure after a MemoryPack round trip | The binary to string conversion is lossy. See the caution above. |
| Registered MemoryPack but JSON is still used | `AddMemoryPackSerialization` ran before `AddCoreServices()`. Call it after. |
| Private-setter properties are not populated | Using a serializer without the Squirrel contract resolver. Use `NewtonsoftSerializerSerializerOptions` settings. |
| Configurator has no effect | `MemoryPackSerializerOptions` properties may be init-only. |

## Next steps

- [Core utilities](/guide/modules/core/utilities) for the default serializer settings.
- [Messaging](/guide/modules/core/messaging) for message envelopes.
- [Wolverine messaging](/guide/modules/wolverine) for configuring payload serialization on the broker.
- [Caching](/guide/modules/caching) for the cache module.
