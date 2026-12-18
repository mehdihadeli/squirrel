---
title: Modules and the gateway
description: Load several feature modules into one Squirrel.Web host with IModuleConfiguration, optional isolated composition roots and GatewayProcessor.
---

# Modules and the gateway

A Squirrel service can be split into feature modules. Each module is a class implementing `Squirrel.Abstractions.Web.Module.IModuleConfiguration`. `Squirrel.Web` discovers these classes, lets each register its own services and endpoints, and gives other modules a typed gateway to send commands and queries into a module without referencing its internals.

## At a glance

- **Package:** `Squirrel.Web`
- **Namespaces:** `Squirrel.Abstractions.Web.Module`, `Squirrel.Abstractions.Web`, `Squirrel.Web.Module`, `Squirrel.Web`, `Squirrel.Web.Minimal.Extensions`
- **Install:** `dotnet add package Squirrel.Web`
- **Registration:** `builder.AddModulesServices(...)`, `app.ConfigureModules()`, `app.MapModulesEndpoints()`
- **Key types:** `IModuleConfiguration`, `ISharedModulesConfiguration`, `ICompositionRoot`, `CompositionRoot`, `CompositionRootRegistry`, `IGatewayProcessor<TModule>`, `GatewayProcessor<TModule>`

## Why modules

A modular monolith keeps feature boundaries inside one deployable. Each module owns its services, persistence and endpoints. Other modules should not see its internal types. The module hooks in `Squirrel.Web` give each module three places to participate in the host:

1. Service registration, before the host is built.
2. Middleware or startup work, after the host is built.
3. Endpoint mapping.

```mermaid
flowchart TD
    P["Program.cs"] --> A["AddModulesServices"]
    A --> B["IModuleConfiguration.AddModuleServices (each module)"]
    P --> C["builder.Build()"]
    C --> D["ConfigureModules"]
    D --> E["IModuleConfiguration.ConfigureModule (each module)"]
    P --> F["MapModulesEndpoints"]
    F --> G["IModuleConfiguration.MapEndpoints (each module)"]
```

## The contracts

### `IModuleConfiguration`

```csharp
public interface IModuleConfiguration
{
    WebApplicationBuilder AddModuleServices(WebApplicationBuilder builder);
    Task<WebApplication> ConfigureModule(WebApplication app);
    IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints);
}
```

| Method | Called | Use it for |
| --- | --- | --- |
| `AddModuleServices` | During `AddModulesServices`, before `Build()` | Registering the module's services, options, DbContext, handlers |
| `ConfigureModule` | During `ConfigureModules`, after `Build()` | Running migrations, warming caches, adding module middleware |
| `MapEndpoints` | During `MapModulesEndpoints` | Mapping the module's routes |

A module class must be a non-abstract, non-generic class with a public parameterless constructor. Classes that do not meet this are silently skipped by the scanner.

### `ISharedModulesConfiguration`

`ISharedModulesConfiguration` has the same three phases with different names (`AddSharedModuleServices`, `ConfigureSharedModule`, `MapSharedModuleEndpoints`). In the default (non-isolated) mode, shared modules run **before** regular modules in every phase. Use them for cross-cutting infrastructure that all modules depend on, such as the message bus or authentication.

### `ICompositionRoot`

| Member | Purpose |
| --- | --- |
| `ServiceProvider` | The module's own provider (isolated mode) |
| `ModuleDefinition` | The `IModuleConfiguration` instance that owns the root |
| `CreateScope()` | Creates a scope on the module provider |

`CompositionRoot` is the sealed implementation. `CompositionRootRegistry` is a static registry keyed by the module's type:

| Member | Purpose |
| --- | --- |
| `CompositionRoots` | Snapshot of all registered roots |
| `RootServiceProvider` | The host provider, set by `ConfigureModules` |
| `Add`, `Remove` | Register or remove a root |
| `GetByModule<TModule>()` | Find the root of a module type, or `null` |
| `GetByModule(IModuleConfiguration)` | Find the root for a module instance, or `null` |
| `GetByModuleByAssemblyName(string)` | Find the root by the module assembly name |

## Writing a module

```csharp
using Squirrel.Abstractions.Web.Module;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;

namespace Orders;

public sealed class OrdersModule : IModuleConfiguration
{
    public WebApplicationBuilder AddModuleServices(WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<IOrderPricing, OrderPricing>();
        return builder;
    }

    public Task<WebApplication> ConfigureModule(WebApplication app) => Task.FromResult(app);

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/orders/{id:guid}", (Guid id) => Results.Ok(new { id }));
        return endpoints;
    }
}
```

## Registering modules in the host

```csharp
using Squirrel.Web.Minimal.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddModulesServices(typeof(OrdersModule).Assembly, typeof(CatalogModule).Assembly);

var app = builder.Build();

await app.ConfigureModules();
app.MapModulesEndpoints();

app.Run();
```

### Overloads of `AddModulesServices`

| Overload | Behavior |
| --- | --- |
| `AddModulesServices(params Assembly[] scanAssemblies)` | Scans the given assemblies. If none are given, scans the assemblies that reference `Squirrel.Web`. Modules share the host `IServiceCollection`. |
| `AddModulesServices(bool useCompositionRootForModules, params Assembly[] scanAssemblies)` | With `false`, same as above. With `true`, each module gets an isolated composition root (see below). |

> [!NOTE]
> `AddModulesServices` is an extension on `WebApplicationBuilder`, not on `IHostApplicationBuilder`, because the module contract takes a `WebApplicationBuilder`.

Each discovered module is instantiated with `Activator.CreateInstance`, its `AddModuleServices` is called, and the instance is registered as a singleton of its own type. `ConfigureModules` and `MapModulesEndpoints` resolve the registered `IModuleConfiguration` and `ISharedModulesConfiguration` services and call them in order.

## Isolated composition roots

With `useCompositionRootForModules: true` each module gets its own service provider:

1. A new `WebApplicationBuilder` is created with the same environment name, content root and application name.
2. The host configuration is added to it, and every descriptor already in the host `IServiceCollection` is copied across.
3. `AddModuleServices` runs against that builder, so the module's registrations exist **only** in its builder.
4. A provider is built with `ValidateScopes = true` and wrapped in a `CompositionRoot`, which is added to `CompositionRootRegistry`.
5. The module and its root are registered as `IModuleConfiguration` and `ICompositionRoot` in the host.

```mermaid
flowchart LR
    H["Host services"] -- "descriptors copied" --> M1["Orders provider"]
    H -- "descriptors copied" --> M2["Catalog provider"]
    M1 --> R["CompositionRootRegistry"]
    M2 --> R
    R --> G["GatewayProcessor of TModule"]
```

> [!WARNING]
> Services registered **before** `AddModulesServices` are copied to every module. Services a module registers stay inside that module, and the host cannot resolve them. Singletons registered by type or factory are created once per provider, so the host and each module get their own instances. Only singletons registered as ready-made instances are shared.

> [!WARNING]
> The isolated branch only discovers `IModuleConfiguration` classes. `ISharedModulesConfiguration` classes are ignored when `useCompositionRootForModules` is `true`. Register shared infrastructure in `Program.cs` instead.

> [!NOTE]
> Only services registered up to that point are copied. Register shared infrastructure first and call `AddModulesServices` last.

## The gateway

`IGatewayProcessor<TModule>` runs work in a module's service scope without exposing the module's types. `GatewayProcessor<TModule>` is the implementation. For a module with an isolated composition root it uses the module's provider; otherwise it falls back to the host provider.

| Member | Purpose |
| --- | --- |
| `ExecuteScopeAsync(Func<IServiceProvider, ValueTask>)` | Run an action in a new async scope |
| `ExecuteScopeAsync<TResult>(...)` | Same, returning a value |
| `SendCommandAsync<TResponse>(ICommand<TResponse>, ct)` | Send a command that returns a response |
| `SendCommandAsync<TCommand>(TCommand, ct)` | Send a command with no response |
| `ExecuteCommand(Func<ICommandBus, Task>)` and `ExecuteCommand<TResult>(...)` | Use the module's `ICommandBus` directly |
| `SendQueryAsync<TResponse>(IQuery<TResponse>, ct)` | Send a query |
| `ExecuteQuery<TResult>(Func<IQueryBus, Task<TResult>>)` | Use the module's `IQueryBus` directly |
| `Publish(Func<IExternalEventBus, Task>)` | Publish through the module's `IExternalEventBus` |

Every call creates a new scope, resolves the bus from it, runs the action and disposes the scope. That is the right lifetime for one operation, but it also means each call opens its own unit of work.

Register the gateway as a generic service, then inject it where a module needs to call another module:

```csharp
builder.Services.AddSingleton(typeof(IGatewayProcessor<>), typeof(GatewayProcessor<>));
```

```csharp
public sealed class CheckoutEndpoint(IGatewayProcessor<CatalogModule> catalog)
{
    public async Task<decimal> GetPriceAsync(Guid productId, CancellationToken ct)
    {
        var product = await catalog.SendQueryAsync(new GetProduct(productId), ct);
        return product.Price;
    }
}
```

> [!NOTE]
> `Squirrel.Web` does not register `IGatewayProcessor<TModule>` for you. The registration above is the application's responsibility. `GatewayProcessor<TModule>` takes only an `IServiceProvider`, so any lifetime works; a singleton is fine because it creates scopes per call.

## Usage scenarios

### Single assembly, shared container

Use this when the features are folders in one project and you only want a convention for grouping registrations and routes.

```csharp
builder.AddModulesServices(typeof(Program).Assembly);
var app = builder.Build();
await app.ConfigureModules();
app.MapModulesEndpoints();
```

Why this configuration: every module shares the host container, so there is no copying and no isolation cost. Any module can resolve any registered service, which is simple but gives no boundary enforcement.

### Several module assemblies

Use this when each bounded context is its own class library referenced by the host.

```csharp
builder.AddModulesServices(
    typeof(OrdersModule).Assembly,
    typeof(CatalogModule).Assembly,
    typeof(BillingModule).Assembly);
```

Why this configuration: the scanner only looks at the assemblies you pass, which makes the set of loaded modules explicit. Passing no assemblies scans everything that references `Squirrel.Web`, which is convenient but less predictable.

### Shared infrastructure module plus feature modules

Use this when feature modules rely on common infrastructure such as messaging or authentication.

```csharp
public sealed class InfrastructureModule : ISharedModulesConfiguration
{
    public WebApplicationBuilder AddSharedModuleServices(WebApplicationBuilder builder)
    {
        builder.AddCustomProblemDetails([typeof(InfrastructureModule).Assembly]);
        builder.AddCustomVersioning();
        return builder;
    }

    public Task<WebApplication> ConfigureSharedModule(WebApplication app)
    {
        app.UseExceptionHandler();
        return Task.FromResult(app);
    }

    public IEndpointRouteBuilder MapSharedModuleEndpoints(IEndpointRouteBuilder endpoints) => endpoints;
}
```

Why this configuration: shared modules run before every feature module in all three phases, so exception handling and versioning are in place before any module registers or maps anything.

### Isolated modules with a gateway

Use this when you want hard boundaries and typed cross-module calls.

```csharp
builder.Services.AddSingleton(typeof(IGatewayProcessor<>), typeof(GatewayProcessor<>));

builder.AddModulesServices(
    useCompositionRootForModules: true,
    typeof(OrdersModule).Assembly,
    typeof(CatalogModule).Assembly);

var app = builder.Build();
await app.ConfigureModules();
app.MapModulesEndpoints();
```

Why this configuration: each module resolves its own services, so a handler in `Orders` cannot accidentally depend on a `Catalog` repository. Cross-module calls go through `IGatewayProcessor<CatalogModule>`. The cost is duplicated singletons and one provider per module at startup.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Module not discovered | The class is abstract, generic, has no public parameterless constructor, or is in an assembly not passed to `AddModulesServices` |
| Routes missing | `MapModulesEndpoints` was not called, or it ran before `ConfigureModules` |
| `GatewayProcessor` throws when resolving a bus | The module's provider has no `ICommandBus` or `IQueryBus`; register `AddCoreServices` and the mediator in the module or before `AddModulesServices` |
| Service registered in the module is not found in the host | Isolated mode keeps module registrations inside the module provider |
| Service registered after `AddModulesServices` is missing in a module | Descriptors are copied at module build time; register shared services first |

## Next steps

- [Minimal endpoints](/guide/modules/web/endpoints) covers class-based endpoints that a module can map.
- [Architecture](/guide/architecture) shows how modules relate to the rest of a Squirrel service.
- [Modular composition](/guide/concepts/modular-composition) explains the design trade-offs.
- [Commands and queries](/guide/modules/core/commands-and-queries) describes the buses the gateway calls.
