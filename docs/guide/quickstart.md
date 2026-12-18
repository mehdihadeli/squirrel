---
title: Quickstart
description: Install Squirrel packages, register the common services in a .NET 10 web application, and run a first command, query and health check in a few minutes.
---

# Quickstart

This page takes an empty ASP.NET Core project to a service that uses Squirrel's command and query buses, problem details, resiliency defaults, OpenTelemetry and health checks. It then shows which optional packages to add next.

## Requirements

- .NET SDK 10 (`net10.0` is the target framework of every package)
- An application built on `Microsoft.Extensions.Hosting` (`WebApplication` or a worker `Host`)
- Access to the Squirrel NuGet packages

## 1. Install packages

Start with the foundation package. Its **NuGet id is `Squirrel.CoreKit`**, while its project and namespaces are `Squirrel.Core`.

```bash
dotnet add package Squirrel.CoreKit
dotnet add package Squirrel.Web
dotnet add package Squirrel.Resiliency
dotnet add package Squirrel.OpenTelemetry
dotnet add package Squirrel.HealthCheck
dotnet add package Mediator.Abstractions
dotnet add package Mediator.SourceGenerator
```

> [!NOTE]
> Squirrel builds on the [Mediator](https://github.com/martinothamar/Mediator) source generator. The application registers `AddMediator` itself so the generator can find its handlers. See [Commands and queries](/guide/modules/core/commands-and-queries).

## 2. Register services

```csharp
using Squirrel.Core.Extensions;
using Squirrel.Core.Pipelines;
using Squirrel.HealthCheck;
using Squirrel.OpenTelemetry.Extensions;
using Squirrel.Resiliency;
using Squirrel.Web.ProblemDetail;

var builder = WebApplication.CreateBuilder(args);

// 1. Mediator first, with the Squirrel pipeline behaviors.
builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors =
    [
        typeof(DiagnosticsPipelineBehavior<,>),
        typeof(LoggingBehavior<,>),
    ];
});

// 2. Squirrel core services (buses, options, diagnostics hooks).
builder.AddCoreServices();

// 3. Platform services.
builder.AddCustomResiliency();
builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddDefaultOpenTelemetry();
builder.AddDefaultHealthChecks();

var app = builder.Build();

app.UseExceptionHandler();
app.MapDefaultHealthChecks();
app.MapDefaultOpenTelemetry();

app.Run();
```

Order matters in one place: register Mediator **before** `AddCoreServices()`, because the core registers a placeholder mediator with `TryAdd` that throws if used.

## 3. Add a command and a query

```csharp
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Queries;
using Squirrel.Core.Commands;
using Squirrel.Core.Queries;

public sealed record CreateProduct(string Name, decimal Price) : ICommand<Guid>;

public sealed class CreateProductHandler : CommandHandler<CreateProduct, Guid>
{
    protected override ValueTask<Guid> HandleCommandAsync(CreateProduct command, CancellationToken ct) =>
        ValueTask.FromResult(Guid.NewGuid());
}

public sealed record GetProduct(Guid Id) : IQuery<ProductDto>;
public sealed record ProductDto(Guid Id, string Name);
```

The handler base classes are described in [Commands and queries](/guide/modules/core/commands-and-queries).

Call them through the buses:

```csharp
app.MapPost("/products", async (CreateProduct command, ICommandBus bus, CancellationToken ct) =>
    Results.Created("/products", await bus.SendAsync(command, ct)));
```

## 4. Run and check

```bash
dotnet run
curl http://localhost:5000/alive
curl http://localhost:5000/health
curl http://localhost:5000/metrics
```

`/alive` and `/health` come from [Health checks](/guide/modules/health-check). `/metrics` is the Prometheus endpoint from [OpenTelemetry](/guide/modules/opentelemetry).

## What to add next

| Need | Package | Guide |
| --- | --- | --- |
| Relational persistence | `Squirrel.Persistence.EfCore.Postgres` | [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres) |
| Document persistence | `Squirrel.Persistence.Mongo` | [MongoDB](/guide/modules/persistence-mongo) |
| Event sourcing | `Squirrel.Persistence.Marten` or `Squirrel.Persistence.EventStoreDB` | [Marten](/guide/modules/persistence-marten), [EventStoreDB](/guide/modules/persistence-eventstoredb) |
| Messaging between services | `Squirrel.Integration.Wolverine` | [Wolverine](/guide/modules/wolverine) |
| In-process messaging and outbox | `Squirrel.Integration.Wolverine.InMemory` | [Wolverine InMemory](/guide/modules/wolverine-inmemory) |
| Query caching | `Squirrel.Caching` | [Caching](/guide/modules/caching) |
| Authentication | `Squirrel.Security` | [Security](/guide/modules/security) |
| Validation | `Squirrel.Validation` | [Validation](/guide/modules/validation) |
| API docs | `Squirrel.OpenApi` | [OpenAPI](/guide/modules/openapi) |
| Structured logs | `Squirrel.SerilogLogging` | [Serilog logging](/guide/modules/serilog-logging) |
| Local infrastructure | `Squirrel.AspireIntegrations` | [Aspire integrations](/guide/modules/aspire-integrations) |

## Configuration in one minute

Squirrel options bind from a configuration section named after the options type. Environment variables use `__` as the separator:

```bash
HealthCheckOptions__RequestTimeoutSecond=2
OpenTelemetryOptions__ServiceName=orders-api
```

See [Configuration](/guide/configuration) for the conventions and a full key index.

## Build from source

```bash
git clone https://github.com/mehdihadeli/Squirrel.git
cd Squirrel
dotnet build Squirrel.slnx -c Release
```

See [Development](/guide/development) for tests and contribution rules.

## Next steps

- [Build your first service](/tutorials/first-service)
- [Architecture](/guide/architecture)
- [Package catalog](/guide/packages)
- [Using these docs with AI tools](/guide/reference/using-with-ai)
