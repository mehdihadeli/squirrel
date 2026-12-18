---
title: Modular composition
description: Build a modular monolith or a set of services from Squirrel packages with module contracts, shared modules, isolated composition roots and in-process messaging between modules.
---

# Modular composition

A **module** is a vertical slice of the application with its own services, endpoints and (optionally) its own data. Squirrel supports modules through the `IModuleConfiguration` contract in `Squirrel.Web`, plus in-process messaging so modules communicate without direct references.

## Why modules

- Clear boundaries inside one deployable (a modular monolith).
- A path to split a module into its own service later: the module talks through messages, not through shared code.
- Smaller, testable registrations instead of one giant `Program.cs`.

```mermaid
flowchart TB
    HOST[Host: Program.cs] --> SH[Shared modules<br/>bus, auth, telemetry]
    HOST --> M1[Orders module]
    HOST --> M2[Catalog module]
    M1 -->|integration events| BUS[In-process bus]
    M2 -->|integration events| BUS
```

## The contract

```csharp
public interface IModuleConfiguration
{
    WebApplicationBuilder AddModuleServices(WebApplicationBuilder builder);
    Task<WebApplication> ConfigureModule(WebApplication app);
    IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints);
}
```

| Phase | Use |
| --- | --- |
| `AddModuleServices` | Register the module's services before `Build()`. |
| `ConfigureModule` | Run after `Build()`, for migrations or warm-up. |
| `MapEndpoints` | Map routes. |

`ISharedModulesConfiguration` has the same three phases and runs before regular modules. Full details are in [Web modules](/guide/modules/web/modules).

## Host

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.AddModulesServices(typeof(OrdersModule).Assembly, typeof(CatalogModule).Assembly);

var app = builder.Build();

await app.ConfigureModules();
app.MapModulesEndpoints();

app.Run();
```

## Communication between modules

| Mechanism | Coupling | When |
| --- | --- | --- |
| Integration events over the in-process bus | Low | Default. Use the contract assembly only. |
| A shared contract interface | Medium | Synchronous queries across modules. |
| Direct references to another module's internals | High | Avoid. |

Use [Wolverine InMemory](/guide/modules/wolverine-inmemory) so events flow in-process, and swap to [Wolverine](/guide/modules/wolverine) with RabbitMQ when you split modules into services.

## Isolation levels

| Level | How | Trade-off |
| --- | --- | --- |
| Shared container | `AddModulesServices(assemblies)` | Simple, but modules can resolve each other's services. |
| Isolated composition roots | `AddModulesServices(true, assemblies)` | Stronger boundaries, cross-module calls go through the gateway. See [Web modules](/guide/modules/web/modules). |
| Separate databases or schemas per module | Module-owned `DbContext` | Prevents cross-module joins. |
| Separate services | Own host, broker | Full independence, more operations. |

## Guidelines

- Each module owns its tables. No cross-module foreign keys or joins.
- Contracts (integration events, public queries) live in a small shared assembly.
- Shared modules contain infrastructure only, never business logic.
- Test a module with the in-memory bus, and test the host for wiring.

## Usage scenarios

### 1. Two modules, one database

Shared container, separate schemas, integration events for notifications.

### 2. Shared infrastructure module

A shared module registers the bus, authentication and telemetry once, feature modules only register their own handlers.

### 3. Isolated modules with a gateway

Isolated roots for strong boundaries, with the gateway as the only cross-module call path.

### 4. Extracting a service

Move the module to its own host, replace the in-memory bus with RabbitMQ, keep the contracts.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Module not discovered | Class is abstract, generic or has no public parameterless constructor. |
| Services missing in a module | Registered in a module that runs later, or in an isolated root. |
| Endpoints missing | `MapModulesEndpoints()` not called. |

## Next steps

- [Web modules](/guide/modules/web/modules)
- [Wolverine InMemory](/guide/modules/wolverine-inmemory)
- [Architecture](/guide/architecture)
