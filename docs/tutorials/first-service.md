---
title: Build your first service
description: Create a web host with Squirrel core services, Mediator, health checks and OpenTelemetry, then add a command, a query and minimal API endpoints that use the buses.
---

# Build your first service

This tutorial sets up a web host with the Squirrel foundation, then adds one command and one query that run through the buses.

## 1. Add the packages

```bash
dotnet add package Squirrel.CoreKit
dotnet add package Squirrel.HealthCheck
dotnet add package Squirrel.OpenTelemetry
dotnet add package Mediator.Abstractions
dotnet add package Mediator.SourceGenerator
```

Squirrel dispatches commands and queries through the Mediator library, which generates its code in your project, so the source generator package belongs to the application.

## 2. Register the services

Replace `Program.cs`:

```csharp
using Mediator;
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Queries;
using Squirrel.Core.Extensions;
using Squirrel.HealthCheck;
using Squirrel.OpenTelemetry.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMediator(options => options.ServiceLifetime = ServiceLifetime.Scoped);

builder.AddCoreServices();
builder.AddDefaultHealthChecks();
builder.AddDefaultOpenTelemetry();

var app = builder.Build();

app.MapDefaultHealthChecks();
app.MapDefaultOpenTelemetry();

app.Run();
```

> [!IMPORTANT]
> Call `AddMediator` before `AddCoreServices()`. Core registers a placeholder mediator with `TryAdd`, which only applies when you have not registered the real one.

- `AddCoreServices()` registers the command and query buses, messaging and the default serializer. See [Core](/guide/modules/core).
- `AddDefaultHealthChecks()` adds the default `live` checks. See [Health checks](/guide/modules/health-check).
- `AddDefaultOpenTelemetry()` configures tracing and metrics. See [OpenTelemetry](/guide/modules/opentelemetry).

## 3. Configure the service name

```json
{
  "InstrumentationName": "my-first-service",
  "OpenTelemetryOptions": {
    "ServiceName": "my-first-service"
  }
}
```

The same value can come from the environment variable `OpenTelemetryOptions__ServiceName`. See [Configuration](/guide/configuration).

## 4. Add a command and a query

```csharp
using Mediator;
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Queries;

namespace MyFirstService.Greetings;

public sealed record SaveGreeting(string Name) : ICommand<Guid>;

public sealed record GetGreeting(Guid Id) : IQuery<string>;

public sealed class GreetingStore
{
    public Dictionary<Guid, string> Items { get; } = new();
}

public sealed class SaveGreetingHandler(GreetingStore store) : ICommandHandler<SaveGreeting, Guid>
{
    public ValueTask<Guid> Handle(SaveGreeting command, CancellationToken cancellationToken)
    {
        var id = Guid.NewGuid();
        store.Items[id] = $"Hello, {command.Name}!";
        return ValueTask.FromResult(id);
    }
}

public sealed class GetGreetingHandler(GreetingStore store) : IQueryHandler<GetGreeting, string>
{
    public ValueTask<string> Handle(GetGreeting query, CancellationToken cancellationToken) =>
        ValueTask.FromResult(store.Items.GetValueOrDefault(query.Id) ?? "not found");
}
```

Register the store with `builder.Services.AddSingleton<GreetingStore>();`. The store is an in-memory placeholder that the [persistence tutorial](/tutorials/efcore-postgres) replaces.

## 5. Call them from endpoints

```csharp
app.MapPost("/greetings", async (string name, ICommandBus commands, CancellationToken ct) =>
{
    var id = await commands.SendAsync(new SaveGreeting(name), ct);
    return Results.Created($"/greetings/{id}", new { id });
});

app.MapGet("/greetings/{id:guid}", async (Guid id, IQueryBus queries, CancellationToken ct) =>
    Results.Ok(await queries.SendAsync(new GetGreeting(id), ct)));
```

Both buses expose `SendAsync`. Endpoints stay thin: they translate HTTP to a message and back. See [Commands and queries](/guide/modules/core/commands-and-queries).

## 6. Run it

```bash
dotnet run
```

```bash
curl -X POST "http://localhost:5000/greetings?name=Ada"
curl http://localhost:5000/health
```

`/health` and `/alive` are mapped by `MapDefaultHealthChecks()`. With the default `UsePrometheusExporter` setting, `MapDefaultOpenTelemetry()` also exposes `/metrics`.

## Variations

| Need | Change |
| --- | --- |
| Group endpoints per feature | Implement `IMinimalEndpoint`, see [Web endpoints](/guide/modules/web/endpoints). |
| Return RFC 9457 errors | `AddCustomProblemDetails`, see [Exception handling](/guide/modules/web/exception-handling). |
| Log and measure every request | Add the Core pipeline behaviors, see [CQRS and the pipeline](/guide/concepts/cqrs-and-pipeline). |
| Skip OpenTelemetry locally | Leave it out, or set the environment to `Test`. |

## Next steps

- Add HTTP features such as CORS, versioning, and rate limiting with [Web](/guide/modules/web).
- Continue with [Cache a query](/tutorials/query-caching).
- Follow a product handler exception through global middleware in [Exception handling](/guide/modules/web/exception-handling#catalog-product-handler-to-http-response).
