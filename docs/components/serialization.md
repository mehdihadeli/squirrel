# Squirrel.Serialization

MemoryPack serialization for application messages and the serializer abstractions.

## Install

```bash
dotnet add package Squirrel.Serialization
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMemoryPackSerialization();
```

| Parameter | Default | Purpose |
| --- | --- | --- |
| `configurator` | `null` | Optional configuration step for the serializer. |

The registration replaces `ISerializer` and `IMessageSerializer` with MemoryPack implementations, registered as transient. The content type is `binary/memorypack`.

The package has no options class. Add MemoryPack attributes or generated formatters to custom message types shared between services.
