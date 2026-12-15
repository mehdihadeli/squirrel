# Web

`Squirrel.Web` contains the ASP.NET Core building blocks for HTTP APIs: rate limiting, CORS, API versioning, response compression, and endpoint mapping for minimal APIs and modules.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddCustomRateLimit()` | `IHostApplicationBuilder` | Adds a fixed-window rate limiter. |
| `AddDefaultCors()` | `IHostApplicationBuilder` | Registers the default CORS policy. |
| `UseDefaultCors()` | `WebApplication` | Applies the CORS policy in the pipeline. |
| `AddCustomVersioning()` | `IHostApplicationBuilder` | Adds API versioning. |
| `AddCompression()` | `IHostApplicationBuilder` | Adds gzip and brotli response compression. |
| `MapMinimalEndpoints()` | `IEndpointRouteBuilder` | Maps minimal API endpoints. |
| `MapModulesEndpoints()` | `IEndpointRouteBuilder` | Maps endpoints contributed by registered modules. |

## Install

```bash
dotnet add package Squirrel.Web
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCustomRateLimit();
builder.AddDefaultCors();
builder.AddCustomVersioning();
builder.AddCompression();

var app = builder.Build();

app.UseDefaultCors();
app.MapMinimalEndpoints();
app.MapModulesEndpoints();

app.Run();
```

## Behavior

- **Rate limiting** uses a fixed window and partitions clients by the first `X-Forwarded-For` address, falling back to the remote IP. Rejected requests return `429` with a ProblemDetails body.
- **CORS** allows any origin in `Development` and `Test`. Other environments read `CorsOptions` and apply the policy named `AllowCustomPolicy`.
- **Versioning** reads the version from the `api-version` header, the query string, or the URL segment. It reports supported versions, assumes the default version when none is sent (default `1.0`), and uses the `'v'VVV` group format.
- **Compression** enables gzip and brotli at the fastest level, including over HTTPS.

## Configuration

| Section | Property | Notes |
| --- | --- | --- |
| `RateLimitOptions` | `Limit`, `PeriodInMs`, `QueueLimit` | Requests allowed per window, window length in milliseconds, and queue size. |
| `CorsOptions` | `AllowedOrigins`, `AllowedMethods` | Used outside `Development` and `Test`. |

```json
{
  "CorsOptions": {
    "AllowedOrigins": [ "https://app.example.com" ],
    "AllowedMethods": [ "GET", "POST" ]
  }
}
```

The equivalent environment variables are `CorsOptions__AllowedOrigins__0` and `CorsOptions__AllowedMethods__0`.

## Environments

The module defines constants for `Development`, `Staging`, `Production`, `Test`, `Docker`, and `DependencyTest`. Use them when you need environment-specific behavior.

## Next steps

- [Security](/guide/modules/security) adds authentication to these endpoints.
- [OpenAPI](/guide/modules/openapi) documents the versioned endpoints.
- [Core](/guide/modules/core) provides the buses the endpoints call.
