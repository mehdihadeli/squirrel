---
title: Architecture
description: How the Squirrel libraries are layered, how a request flows through buses, behaviors, handlers, persistence and messaging, and how to compose modules into a service.
---

# Architecture

Squirrel is a family of small libraries with explicit project references. Lower layers (abstractions and core) know nothing about infrastructure. Optional adapter packages plug databases, brokers, caches and observability tools into those contracts. You compose the packages your service needs, and nothing else is pulled in.

## Layers

```mermaid
flowchart TD
    ABS[Squirrel.Abstractions<br/>contracts and shared models] --> CORE[Squirrel.CoreKit<br/>buses, domain, events, messaging, event sourcing]
    CORE --> WEB[Squirrel.Web, Security, OpenApi, Validation]
    CORE --> PERS[Persistence adapters<br/>EF Core, Mongo, Marten, EventStoreDB]
    CORE --> MSG[Messaging adapters<br/>Wolverine, Wolverine InMemory]
    CORE --> OPS[Operations<br/>OpenTelemetry, Serilog, HealthCheck, Resiliency, Caching]
    WEB --> SVC[Your service]
    PERS --> SVC
    MSG --> SVC
    OPS --> SVC
    ASP[Squirrel.AspireIntegrations] -.AppHost only.-> SVC
```

| Layer | Packages | Responsibility |
| --- | --- | --- |
| Contracts | `Squirrel.Abstractions` | Interfaces for commands, queries, events, messages, persistence and modules. See [Abstractions](/guide/modules/abstractions). |
| Core | `Squirrel.CoreKit` | Default implementations: command and query buses, domain model, event publishing, message persistence, event sourcing, exceptions, diagnostics. See [Core](/guide/modules/core). |
| Platform | `Squirrel.Web`, `Squirrel.Security`, `Squirrel.OpenApi`, `Squirrel.Validation` | HTTP concerns. |
| Persistence | `Squirrel.Persistence.*` | One adapter per store, all implementing the core persistence contracts. |
| Messaging | `Squirrel.Integration.Wolverine*` | Publish and consume integration events and run the outbox. |
| Operations | `Squirrel.OpenTelemetry`, `Squirrel.SerilogLogging`, `Squirrel.HealthCheck`, `Squirrel.Resiliency`, `Squirrel.Caching*`, `Squirrel.Serialization`, `Squirrel.Email` | Cross-cutting runtime features. |
| Local infrastructure | `Squirrel.AspireIntegrations` | AppHost helpers for development containers. |

## Registration model

Every package exposes extension methods on `IHostApplicationBuilder` (or `IServiceCollection`) that follow the same shape:

1. A registration method named `AddXxx`, bound to a configuration section named after its options type.
2. An optional `UseXxx` or `MapXxx` method on `WebApplication` for middleware and endpoints.
3. `TryAdd` registrations wherever it is safe, so your own registration made earlier wins.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMediator(/* behaviors */);
builder.AddCoreServices();
builder.AddCustomResiliency();
builder.AddDefaultOpenTelemetry();
builder.AddDefaultHealthChecks();
builder.AddCustomProblemDetails([typeof(Program).Assembly]);

var app = builder.Build();
app.UseExceptionHandler();
app.MapDefaultHealthChecks();
app.Run();
```

See [Configuration](/guide/configuration) for how options bind, and [Modular composition](/guide/concepts/modular-composition) for splitting a service into modules.

## Request flow

```mermaid
sequenceDiagram
    participant C as Client
    participant E as Endpoint
    participant B as ICommandBus
    participant P as Pipeline behaviors
    participant H as Handler
    participant R as Repository / unit of work
    participant D as Database
    participant O as Outbox
    C->>E: HTTP request
    E->>B: SendAsync(command)
    B->>P: Mediator pipeline
    P->>H: next
    H->>R: load aggregate, change state
    R->>D: save changes
    R->>O: store domain notification / integration events
    H-->>C: result
    O-)C: events delivered after commit
```

Key ideas, each with a concept page:

- **CQRS** keeps state changes and reads in separate message types, see [CQRS and the pipeline](/guide/concepts/cqrs-and-pipeline).
- **Domain events can be mapped to integration events**; durable atomic publication depends on the configured transaction and outbox, see [Events and messaging](/guide/concepts/events-and-messaging).
- **Several persistence styles** share one set of contracts, see [Persistence patterns](/guide/concepts/persistence-patterns) and [Event sourcing](/guide/concepts/event-sourcing).
- **Telemetry is built in**, see [Observability](/guide/concepts/observability).

## A real catalog service

The Food Delivery Catalogs service illustrates how these pieces can fit together. Its current application uses its own `BuildingBlocks` packages, not Squirrel packages, so treat this as an architecture example and use the Squirrel APIs shown in the linked guides when adapting it.

| Catalog workflow | What the application does | Squirrel guide |
| --- | --- | --- |
| HTTP and errors | A versioned endpoint sends a query; shared service defaults register problem details and exception middleware. A missing product throws a 404 application exception. | [Handler-to-HTTP example](/guide/modules/web/exception-handling#catalog-product-handler-to-http-response) |
| Product modeling | Product creation uses value objects and checks category, supplier and brand rules before raising a domain event. | [Domain modeling](/guide/modules/core/domain-modeling) |
| Request validation | Product queries validate IDs; create and update requests have validators. | [Validation](/guide/modules/validation) |
| Writes and reads | Catalog storage configures PostgreSQL for writes and a MongoDB read context; a product-view query also reads a PostgreSQL view using Dapper. | [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres), [MongoDB](/guide/modules/persistence-mongo) |
| Read caching | Product-by-ID queries use per-product keys; update logic defines invalidation. | [Cache a query](/tutorials/query-caching) |
| Integration events | An event mapper produces versioned product and stock events; Wolverine publication topology is configured separately. | [Catalog messaging example](/guide/concepts/events-and-messaging#catalog-product-example) |
| Authorization | Read and write endpoints use separate policies requiring authentication and appropriate scope and permission claims. | [Security](/guide/modules/security) |
| Telemetry | Shared defaults add OpenTelemetry; the supplied Collector configuration can route logs to Loki. | [Collector and Loki tutorial](/tutorials/observability) |

These are patterns, not guarantees that every adapter or sample has equivalent behavior. In particular, verify MongoDB registration, EF interceptors, transactional outbox behavior, caching invalidation timing and authorization configuration against the relevant module's documented limitations before copying a production design.

## Package boundaries

- Packages are independently consumable, but they share one version and central dependency management (`Directory.Packages.props`).
- Adapters depend on core, never on each other. Exceptions are called out in the module pages, for example Wolverine InMemory using PostgreSQL for durability.
- Namespaces keep the `Squirrel.Core` form even though the NuGet id is `Squirrel.CoreKit`.

## Choosing an architecture style

| Style | Packages to combine |
| --- | --- |
| Simple CRUD API | Core, Web, EF Core PostgreSQL or Mongo, Validation, OpenApi |
| CQRS with read cache | Above plus Caching (and Redis) |
| Event-driven microservices | Core, Wolverine, a persistence adapter with outbox, OpenTelemetry |
| Event-sourced service | Core, Marten or EventStoreDB, read projections, Wolverine |
| Modular monolith | Core, Web `Modules`, Wolverine InMemory |

## Next steps

- [Package catalog](/guide/packages)
- [Concepts](/guide/concepts/cqrs-and-pipeline)
- [Build your first service](/tutorials/first-service)
