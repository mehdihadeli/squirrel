# Serialization

`Squirrel.Serialization` replaces the `ISerializer` service with a MemoryPack implementation.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddMemoryPackSerialization(configurator)` | `IServiceCollection` | Replaces `ISerializer` with `MemoryPackObjectSerializer`. The optional `configurator` receives `MemoryPackSerializerOptions`. |

## Install

```bash
dotnet add package Squirrel.Serialization
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMemoryPackSerialization();

var app = builder.Build();
app.Run();
```

## Notes

- The registration replaces the existing `ISerializer` registration, so call it after the module that registers the default serializer.
- MemoryPack needs the `[MemoryPackable]` attribute on serialized types, and those types must be `partial`.

## Next steps

- [Caching](/guide/modules/caching) for the cache module that uses `ISerializer`.
