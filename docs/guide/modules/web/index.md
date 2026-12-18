---
title: Web
description: Squirrel.Web adds ASP.NET Core building blocks to a service - minimal API endpoints, problem details, CORS, rate limiting, versioning, compression and modules.
---

# Web

`Squirrel.Web` is the module that connects a Squirrel service to ASP.NET Core. It registers HTTP concerns that every API needs (error responses, CORS, rate limiting, versioning, compression), discovers class-based minimal API endpoints, and loads other modules of the service through `IModuleConfiguration`. Its namespaces start with `Squirrel.Web`.

## At a glance

- **Package:** `Squirrel.Web` (targets `net10.0`, references `Squirrel.CoreKit` and the ASP.NET Core shared framework)
- **Namespaces:** `Squirrel.Web`, `Squirrel.Web.Cors`, `Squirrel.Web.RateLimit`, `Squirrel.Web.ProblemDetail`, `Squirrel.Web.ProblemDetail.HttpResults`, `Squirrel.Web.Minimal`, `Squirrel.Web.Minimal.Extensions`, `Squirrel.Web.Extensions`, `Squirrel.Web.Module`
- **Install:** `dotnet add package Squirrel.Web`
- **Registration methods:** `AddCustomProblemDetails`, `AddDefaultCors`, `AddCustomRateLimit`, `AddCustomVersioning`, `AddCompression`, `AddMinimalEndpoints`, `AddModulesServices`
- **Pipeline methods:** `UseDefaultCors`, `MapMinimalEndpoints`, `ConfigureModules`, `MapModulesEndpoints`
- **Key types:** `HttpCommand<TRequest>`, `HttpQuery`, `GatewayProcessor<TModule>`, `CompositionRootRegistry`, `DefaultExceptionHandler`, `CorsOptions`, `RateLimitOptions`
- **Contracts live in:** `Squirrel.Abstractions.Web` (see [Abstractions interfaces](/guide/modules/abstractions/interfaces))

## What the module does

ASP.NET Core gives you the primitives (`AddCors`, `AddRateLimiter`, `AddProblemDetails`, `AddApiVersioning`). `Squirrel.Web` wraps them in one-line registration methods with defaults that match the rest of Squirrel: errors become `application/problem+json`, the status code comes from the exception types in `Squirrel.Core`, and endpoints are classes that dispatch to the command and query buses.

The module is a set of independent extension methods. You call the ones you need; none of them depends on another, except where this guide says so.

```mermaid
flowchart TD
    A["Squirrel.Abstractions.Web (contracts)"] --> W["Squirrel.Web"]
    C["Squirrel.CoreKit (exceptions, options helpers)"] --> W
    W --> E["Minimal endpoints"]
    W --> P["Problem details"]
    W --> H["CORS, rate limit, compression, versioning"]
    W --> M["Module loading and gateway"]
    E --> S["Your service"]
    P --> S
    H --> S
    M --> S
```

## Pages in this section

| Page | Covers |
| --- | --- |
| [Minimal endpoints](/guide/modules/web/endpoints) | `IMinimalEndpoint` classes, `HttpCommand<TRequest>`, `HttpQuery`, versioned route groups |
| [Exception handling and problem details](/guide/modules/web/exception-handling) | `AddCustomProblemDetails`, status code mapping, custom `IProblemDetailMapper`, typed problem results |
| [CORS, rate limiting, compression and versioning](/guide/modules/web/http-pipeline) | `AddDefaultCors`, `AddCustomRateLimit`, `AddCompression`, `AddCustomVersioning`, request helpers |
| [Modules and the gateway](/guide/modules/web/modules) | `IModuleConfiguration`, composition roots, `GatewayProcessor<TModule>` |

## When to use it

Use `Squirrel.Web` when your service is an ASP.NET Core application that follows the Squirrel conventions: commands and queries sent through buses, exceptions from `Squirrel.Core`, and minimal APIs.

Do not use it when you already have a working error-handling and versioning setup based on MVC controllers and only need a few Squirrel types. The module is built around minimal APIs; it does not register MVC controllers. It still pulls in `Asp.Versioning.Http`, `Asp.Versioning.Mvc.ApiExplorer`, `Microsoft.AspNetCore.OpenApi` and `LinqKit.Core` transitively.

## Install

```bash
dotnet add package Squirrel.Web
```

## Registration

A minimal `Program.cs` that uses the common pieces:

```csharp
using Squirrel.Web.Cors;
using Squirrel.Web.Extensions;
using Squirrel.Web.Minimal.Extensions;
using Squirrel.Web.ProblemDetail;

var builder = WebApplication.CreateBuilder(args);

builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddCustomVersioning();
builder.AddDefaultCors();
builder.AddMinimalEndpoints(typeof(Program).Assembly);

var app = builder.Build();

app.UseExceptionHandler();
app.UseDefaultCors();

app.MapMinimalEndpoints();

app.Run();
```

`AddCustomProblemDetails` needs the assemblies to scan for `IProblemDetailMapper` implementations, so pass at least your own assembly. `UseExceptionHandler()` is not called by the module; you add it to the pipeline yourself.

### All registrations together

This host uses every registration method in the module. It assumes `RateLimitOptions` is configured (see [Configuration](#configuration)) and that a module such as `OrdersModule` implements `IModuleConfiguration`.

```csharp
using Squirrel.Web.Cors;
using Squirrel.Web.Extensions;
using Squirrel.Web.Minimal.Extensions;
using Squirrel.Web.ProblemDetail;
using Squirrel.Web.RateLimit;

var builder = WebApplication.CreateBuilder(args);
var assembly = typeof(Program).Assembly;

builder.AddCustomProblemDetails([assembly]);
builder.AddCompression();
builder.AddCustomVersioning();
builder.AddDefaultCors();
builder.AddCustomRateLimit();
builder.AddMinimalEndpoints(assembly);
builder.AddModulesServices(assembly);

var app = builder.Build();

app.UseExceptionHandler();
app.UseResponseCompression();
app.UseDefaultCors();
app.UseRateLimiter();

await app.ConfigureModules();

app.MapMinimalEndpoints();
app.MapModulesEndpoints();

app.Run();
```

> [!IMPORTANT]
> The registration methods only add services. The module never calls `UseExceptionHandler`, `UseResponseCompression` or `UseRateLimiter` for you. If you forget them, the services are registered but have no effect.

## Registration reference

| Method | Receiver | Namespace | Purpose |
| --- | --- | --- | --- |
| `AddCustomProblemDetails(Assembly[], Action<ProblemDetailsOptions>?, bool, bool)` | `IHostApplicationBuilder` | `Squirrel.Web.ProblemDetail` | Registers the exception handler, problem details and mapper discovery. |
| `AddDefaultCors()` | `IHostApplicationBuilder` | `Squirrel.Web.Cors` | Registers a permissive CORS policy in Development and Test, and an origin allow-list elsewhere. |
| `UseDefaultCors()` | `WebApplication` | `Squirrel.Web.Cors` | Applies the matching CORS policy. |
| `AddCustomRateLimit()` | `IHostApplicationBuilder` | `Squirrel.Web.RateLimit` | Registers a global fixed-window limiter partitioned by client IP. |
| `AddCustomVersioning()` | `IHostApplicationBuilder` | `Squirrel.Web.Extensions` | Registers API versioning and the versioned API explorer. |
| `AddCompression()` | `IHostApplicationBuilder` | `Squirrel.Web.Extensions` | Registers response compression for HTTPS with Gzip and Brotli at the fastest level. |
| `AddMinimalEndpoints(params Assembly[])` | `IHostApplicationBuilder` | `Squirrel.Web.Minimal.Extensions` | Scans for `IMinimalEndpoint` implementations. |
| `MapMinimalEndpoints()` | `IEndpointRouteBuilder` | `Squirrel.Web.Minimal.Extensions` | Maps the discovered endpoints into versioned groups. |
| `AddModulesServices(...)` | `WebApplicationBuilder` | `Squirrel.Web.Minimal.Extensions` | Discovers and runs `IModuleConfiguration` and `ISharedModulesConfiguration` implementations. |
| `ConfigureModules()` | `WebApplication` | `Squirrel.Web.Minimal.Extensions` | Calls `ConfigureModule` on every module. |
| `MapModulesEndpoints()` | `IEndpointRouteBuilder` | `Squirrel.Web.Minimal.Extensions` | Calls `MapEndpoints` on every module. |

## Configuration

Only two registrations read configuration. Both bind a section named after the options class and follow the `__` environment variable rule.

| Section | Property | Type | Default | Used by |
| --- | --- | --- | --- | --- |
| `CorsOptions` | `AllowedOrigins` | `string[]` | empty | `AddDefaultCors` outside Development and Test |
| `CorsOptions` | `AllowedMethods` | `string[]` | empty | Bound but not read by the module |
| `CorsOptions` | `AllowedHeaders` | `string[]` | empty | Bound but not read by the module |
| `RateLimitOptions` | `Limit` | `int` | `0` | `AddCustomRateLimit` (permits per window) |
| `RateLimitOptions` | `PeriodInMs` | `double` | `0` | `AddCustomRateLimit` (window length in milliseconds) |
| `RateLimitOptions` | `QueueLimit` | `int` | `0` | `AddCustomRateLimit` (queued requests per partition) |

Minimal `appsettings.json`:

```json
{
  "CorsOptions": {
    "AllowedOrigins": ["https://shop.example.com"]
  },
  "RateLimitOptions": {
    "Limit": 100,
    "PeriodInMs": 60000,
    "QueueLimit": 0
  }
}
```

All options, with the equivalent environment variables:

```json
{
  "CorsOptions": {
    "AllowedOrigins": ["https://shop.example.com", "https://admin.example.com"],
    "AllowedMethods": ["GET", "POST"],
    "AllowedHeaders": ["Authorization", "Content-Type"]
  },
  "RateLimitOptions": {
    "Limit": 100,
    "PeriodInMs": 60000,
    "QueueLimit": 10
  }
}
```

```bash
CorsOptions__AllowedOrigins__0=https://shop.example.com
CorsOptions__AllowedOrigins__1=https://admin.example.com
CorsOptions__AllowedMethods__0=GET
CorsOptions__AllowedMethods__1=POST
CorsOptions__AllowedHeaders__0=Authorization
CorsOptions__AllowedHeaders__1=Content-Type
RateLimitOptions__Limit=100
RateLimitOptions__PeriodInMs=60000
RateLimitOptions__QueueLimit=10
```

> [!NOTE]
> `AllowedMethods` and `AllowedHeaders` exist on `CorsOptions` but the non-development policy always calls `AllowAnyHeader()` and `AllowAnyMethod()`. Setting them has no effect today.

The rest of the module (problem details, versioning, compression, endpoints) has no configuration keys. Their behavior is fixed in code and described on the sub-pages.

## The Environments class

`Squirrel.Web.Environments` defines string constants for environment names: `Development`, `Staging`, `Production`, `Test`, `Docker` and `DependencyTest`. `AddDefaultCors` checks `IsDevelopment()` and `IsTest()` (the latter from `Squirrel.Core.Web.Extensions`), so the `Test` environment name matters for CORS.

## Testing

The projects `tests/Squirrel.Web/Squirrel.Web.UnitTests` and `tests/Squirrel.Web/Squirrel.Web.IntegrationTests` currently contain only a discovery test (`Test_project_is_discoverable`) that asserts `true`. They check that the test projects load; they do not exercise the module. Treat the behavior described in this section as read from the source, and write your own tests for the parts you depend on.

A host-level test with `WebApplicationFactory<Program>` is the practical way to test endpoints, error responses and CORS together. Set the environment to `Test` or `Development` to get the permissive CORS policy.

## Usage scenarios

### Local development API

Use this when you run the service on your machine and a front-end on another port calls it.

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddDefaultCors();
builder.AddMinimalEndpoints(typeof(Program).Assembly);
```

No configuration file is needed. In the `Development` environment `AddDefaultCors` registers a policy that allows any origin, header and method, and `UseDefaultCors` applies it. Stack traces appear in problem details responses.

Why this configuration: the defaults favor fast feedback. Do not carry the permissive CORS policy to a shared environment; it switches off by environment name, so a service running as `Staging` uses the allow-list instead.

### Public API behind a gateway with rate limiting

Use this when the service sits behind a reverse proxy and you want a per-client request budget.

```json
{
  "CorsOptions": { "AllowedOrigins": ["https://shop.example.com"] },
  "RateLimitOptions": { "Limit": 60, "PeriodInMs": 60000, "QueueLimit": 0 }
}
```

```bash
CorsOptions__AllowedOrigins__0=https://shop.example.com
RateLimitOptions__Limit=60
RateLimitOptions__PeriodInMs=60000
RateLimitOptions__QueueLimit=0
```

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddDefaultCors();
builder.AddCustomRateLimit();

var app = builder.Build();
app.UseExceptionHandler();
app.UseDefaultCors();
app.UseRateLimiter();
```

Why this configuration: the limiter partitions by the first address in `X-Forwarded-For`, or the connection's remote address. Your proxy must overwrite that header, otherwise clients can set it themselves and pick their own partition.

### Modular monolith

Use this when several bounded contexts live in one process and each declares its own services and endpoints.

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddCustomVersioning();
builder.AddModulesServices(typeof(OrdersModule).Assembly, typeof(CatalogModule).Assembly);

var app = builder.Build();
app.UseExceptionHandler();

await app.ConfigureModules();
app.MapModulesEndpoints();
```

Why this configuration: modules own their registrations and routes, so adding a bounded context does not change `Program.cs`. See [Modules and the gateway](/guide/modules/web/modules) for the isolated composition root mode.

### Compressed, versioned public API

Use this for a read-heavy API with several client generations.

```csharp
builder.AddCompression();
builder.AddCustomVersioning();
builder.AddMinimalEndpoints(typeof(Program).Assembly);

var app = builder.Build();
app.UseResponseCompression();
app.MapMinimalEndpoints();
```

Why this configuration: clients select a version with the `api-version` header, the `api-version` query string value or a URL segment. Compression runs at the fastest level, which keeps CPU use low at the cost of a larger payload than the maximum level.

## Next steps

- [Minimal endpoints](/guide/modules/web/endpoints) shows how to write and map an endpoint class.
- [Exception handling and problem details](/guide/modules/web/exception-handling) explains the three registration modes and the status code mapping.
- [Core exceptions](/guide/modules/core/exceptions) lists the exception types the mapper understands.
- [Quickstart](/guide/quickstart) builds a first service with the Web module.
