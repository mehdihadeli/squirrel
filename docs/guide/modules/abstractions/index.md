# Abstractions

`Squirrel.Abstractions` holds the shared contracts that other Squirrel modules and your application code depend on: messages, commands, queries, gateway processing, filtering models, and composition root interfaces. It has no runtime services of its own, so there is nothing to register.

## What it contains

| Area | Examples | Purpose |
| --- | --- | --- |
| Filtering | `FilterModel` (`FieldName`, `Comparision`, `FieldValue`) | Describes a single field filter for list queries. |
| Gateway | `IGatewayProcessor` | Entry point that dispatches requests through the command and query buses. |
| Commands | `IAsyncCommand` | Contract for asynchronous commands. |
| Queries | `IItemQuery` | Contract for item lookups. |
| Composition | `ICompositionRoot` | Lets a module describe its own service and endpoint registration. |

## Install

Abstractions are pulled in automatically by the modules that use them. Add the package directly only when you want to reference the contracts from a class library that should not depend on runtime modules.

```bash
dotnet add package Squirrel.Abstractions
```

## Use in code

```csharp
using Squirrel.Abstractions;

public sealed class ProductFilter
{
    public FilterModel[] Filters { get; init; } = [];
}
```

## Next steps

- [Core](/guide/modules/core) registers the runtime that consumes these contracts.
- [Web](/guide/modules/web) hosts the endpoints that expose them over HTTP.
- [All packages](/guide/packages) lists every module.
