---
title: Core
description: Hub for Squirrel.Core (package Squirrel.CoreKit): domain modeling, commands and queries, events, messaging, persistence, event sourcing, exceptions, diagnostics, utilities.
---

# Core

`Squirrel.Core` (NuGet package `Squirrel.CoreKit`) is the runtime foundation of Squirrel. It implements the contracts from [Abstractions](/guide/modules/abstractions): the command and query buses, domain modeling building blocks, events, message envelopes, EF Core persistence, event sourcing, an exception hierarchy, diagnostics and utilities. The other modules build on it. This page explains how the pieces fit together, how to register the module, and which page covers which topic.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`)
- Install: `dotnet add package Squirrel.CoreKit`
- Namespaces: `Squirrel.Core.*` (for example `Squirrel.Core.Commands`, `Squirrel.Core.Messages`, `Squirrel.Core.Persistence`, `Squirrel.Core.Diagnostics`)
- Registration: `builder.AddCoreServices()`; optional `AddCommandBus()`, `AddInMemoryEventStore()`, `AddEventSourcing<TEventStore>()`, `AddDiagnostics(name)`
- Key types: `ApplicationSieveProcessor`, `PageRequest`, `DiagnosticsProvider`, `JwtOptions`, `OAuthOptions`, `ServiceActivator`

> [!NOTE]
> The NuGet package id is `Squirrel.CoreKit`, while the project and the namespaces are named `Squirrel.Core`. Use `Squirrel.CoreKit` in `dotnet add package` and in `PackageReference`.

## What Core contains

| Area | Page |
| --- | --- |
| Entity, aggregate, value object, enumeration and business rule building blocks | [Domain modeling](/guide/modules/core/domain-modeling) |
| Command bus, async command bus, query bus, handler base classes, paging types and pipeline behaviors | [Commands and queries](/guide/modules/core/commands-and-queries) |
| Domain events, domain notification events, integration event wrappers, publishers and the internal event bus | [Events](/guide/modules/core/events) |
| Message base records, envelopes, headers, `MessagingOptions`, the in-process `MessagePublisher` and null services | [Messaging](/guide/modules/core/messaging) |
| EF Core unit of work, transaction behavior, repositories, `DbContext` base class, interceptors and ID converters | [Persistence](/guide/modules/core/persistence) |
| Event-sourced aggregates, stream names, aggregate store, in-memory event store and read projections | [Event sourcing](/guide/modules/core/event-sourcing) |
| Exception hierarchy with HTTP status codes, domain and business rule exceptions, `ProblemDetails` mapping | [Exceptions](/guide/modules/core/exceptions) |
| Activities, metrics, trace propagation and telemetry tags | [Diagnostics](/guide/modules/core/diagnostics) |
| Extension methods, type helpers, ID generators, security options, serializers, web helpers and `ServiceActivator` | [Utilities](/guide/modules/core/utilities) |

## How the pieces fit together

A request becomes a command or a query. The bus runs it through pipeline behaviors into a handler. The handler changes an aggregate, and the persistence layer saves the aggregate together with its events. Messages leave the service through the outbox.

```mermaid
flowchart LR
    A["Endpoint"] --> B["Command or query bus"]
    B --> C["Pipeline behaviors"]
    C --> D["Handler"]
    D --> E["Aggregate"]
    E --> F["Events"]
    D --> G["Unit of work"]
    F --> G
    G --> H[("Database")]
    G --> I["Outbox"]
    I --> J["Message broker"]
```

See [Commands and queries](/guide/modules/core/commands-and-queries), [Events](/guide/modules/core/events) and [Persistence](/guide/modules/core/persistence) for each step. If you are new to Squirrel, read the pages in the order of the table above.

## Install and register

```bash
dotnet add package Squirrel.CoreKit
```

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();

var app = builder.Build();
app.Run();
```

`AddCoreServices()` is an extension on `IHostApplicationBuilder`. It scans the assemblies that reference the calling assembly (`Assembly.GetCallingAssembly().GetReferencingAssemblies()`), so call it from your composition root, usually `Program.cs`.

| Registered by `AddCoreServices()` | Lifetime and notes |
| --- | --- |
| `ISieveProcessor` as `ApplicationSieveProcessor` | Scoped, `TryAdd`, used for filtering and sorting |
| Default Newtonsoft `ISerializer` and `IMessageSerializer` | Registered by the default serializer setup |
| Command bus | Same as calling `AddCommandBus()` |
| Query bus | Registered internally, no public method |
| Events and messages | Handlers found by scanning the referencing assemblies |
| Database executors | Found by scanning the referencing assemblies |
| `IMediator` as `NullMediator` | Scoped, `TryAdd`, so another mediator registration wins |

> [!IMPORTANT]
> `AddCoreServices()` does not call `AddDiagnostics`, does not register an event store and does not register a persistence provider. Add those explicitly.

| Optional method | Target | Purpose |
| --- | --- | --- |
| `AddCommandBus()` | `IServiceCollection` | Registers only the command bus. |
| `AddInMemoryEventStore()` | `IServiceCollection` | Registers event sourcing on the in-memory event store, for tests and local development. |
| `AddEventSourcing<TEventStore>(params Assembly[])` | `IServiceCollection` | Registers the aggregate store, your `IEventStore` and read projections. Scans referencing assemblies when none are passed. |
| `AddDiagnostics(string instrumentationName)` | `IHostApplicationBuilder` | Registers `DiagnosticsProvider` and sets the telemetry tag names. See [Diagnostics](/guide/modules/core/diagnostics). |

## Configuration

Core options bind from a section named after the class. Environment variables use `__` at each nesting level, and `__0`, `__1` for list items.

| Section | Property | Type | Default | Environment variable |
| --- | --- | --- | --- | --- |
| `MessagingOptions` | `OutboxEnabled` | `bool` | `true` | `MessagingOptions__OutboxEnabled` |
| `MessagingOptions` | `InboxEnabled` | `bool` | `true` | `MessagingOptions__InboxEnabled` |

Core does not bind `JwtOptions` or `OAuthOptions`. They are declared in `Squirrel.Core.Security` and read by other modules such as [Security](/guide/modules/security) and [OpenAPI](/guide/modules/openapi). Their properties are described in [Utilities](/guide/modules/core/utilities).

Minimal configuration:

```json
{
  "MessagingOptions": {
    "OutboxEnabled": true
  }
}
```

Complete configuration:

```json
{
  "MessagingOptions": {
    "OutboxEnabled": true,
    "InboxEnabled": true
  }
}
```

```bash
MessagingOptions__OutboxEnabled=true
MessagingOptions__InboxEnabled=true
```

## Usage scenarios

### Local development without infrastructure

Use this when you want fast feedback and no database or broker yet.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.Services.AddInMemoryEventStore();

var app = builder.Build();
app.Run();
```

```bash
MessagingOptions__OutboxEnabled=false
MessagingOptions__InboxEnabled=false
```

Why this configuration: the in-memory event store needs no external service and the outbox and inbox are off. State is lost when the process stops, so do not use it in production.

### Service with tracing and metrics

Use this when you run the service behind an OpenTelemetry collector.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.AddDiagnostics("orders-api");

var app = builder.Build();
app.Run();
```

Why this configuration: `AddDiagnostics` creates the activity source and meter under one instrumentation name, here `orders-api`. Pick a unique name per service so telemetry can be told apart. Export is configured by [OpenTelemetry](/guide/modules/opentelemetry).

### Event-sourced service with a durable store

Use this when the event history is the source of truth and a durable store is available.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.Services.AddEventSourcing<MyEventStore>(typeof(Program).Assembly);

var app = builder.Build();
app.Run();
```

Why this configuration: `AddEventSourcing<TEventStore>` lets you plug in your own `IEventStore` implementation, here a hypothetical `MyEventStore`, and limits projection scanning to the assemblies you pass. See [Event sourcing](/guide/modules/core/event-sourcing) and the provider modules [EventStoreDB](/guide/modules/persistence-eventstoredb) and [Marten](/guide/modules/persistence-marten).

## Next steps

- [Domain modeling](/guide/modules/core/domain-modeling) to start with aggregates and value objects.
- [Commands and queries](/guide/modules/core/commands-and-queries) to see how requests flow through the buses.
- [Messaging](/guide/modules/core/messaging) to configure the outbox and inbox.
- [Web](/guide/modules/web) to expose commands and queries over HTTP.
