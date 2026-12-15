# Squirrel.Core

Application and domain building blocks built on `Squirrel.Abstractions`: command and query buses, domain events, paging, exceptions, and option binding.

## Install

```bash
dotnet add package Squirrel.CoreKit
```

The NuGet package is named `Squirrel.CoreKit`. The assembly and namespaces are `Squirrel.Core`.

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCoreServices();
```

`AddCoreServices` takes no parameters beyond the builder. It registers:

- The command bus and query bus.
- Domain event services.
- Diagnostics services.
- Serializers and common application infrastructure used by the other packages.

## Options binding

Use `BindOptions<T>` to bind a configuration section to an options class. It starts from `new()`, binds the section, then runs an optional configurator. A missing section does not throw; the defaults are kept.

| Parameter | Default | Purpose |
| --- | --- | --- |
| `section` | type name of `T` | Configuration section to bind. |
| `configurator` | `null` | Runs after binding, for final overrides. |

Environment variables follow the same rule: use `__` between each level, for example `MyOptions__Setting`.

## Configuration

Core itself has no options section. Options for the other packages are documented on their pages, for example [Security](security.md) for `JwtOptions` and [OpenAPI](openapi.md) for `OpenApiOptions`.
