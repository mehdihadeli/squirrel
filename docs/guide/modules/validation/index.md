# Validation

`Squirrel.Validation` scans an assembly for validators and registers them with the dependency injection container.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddCustomValidators(assembly)` | `IServiceCollection` | Scans the assembly and registers every validator. |

Validators are discovered with Scrutor. Any class that implements `IValidator<>` is registered as its implemented interfaces with a transient lifetime. Existing registrations are skipped.

## Install

```bash
dotnet add package Squirrel.Validation
```

## Register

```csharp
using System.Reflection;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCustomValidators(Assembly.GetExecutingAssembly());

var app = builder.Build();
app.Run();
```

## Write a validator

Implement `IValidator<T>` for the request type you want to validate in a class inside the scanned assembly. Check the `IValidator<T>` definition in `Squirrel.Abstractions` for the exact members to implement.

Keep validators in the assembly you pass to `AddCustomValidators`. Validators in other assemblies are not discovered.

## Next steps

- [Core](/guide/modules/core) for the command and query buses that call validators.
- [Web](/guide/modules/web) for the endpoints that receive the requests.
