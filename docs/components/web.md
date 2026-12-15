# Squirrel.Web

ASP.NET Core web conventions: CORS, compression, API versioning, rate limiting, problem details, and minimal endpoints or modules.

## Install

```bash
dotnet add package Squirrel.Web
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddDefaultCors();
builder.AddCompression();
builder.AddCustomVersioning();
builder.AddCustomRateLimit();
builder.AddCustomProblemDetails([typeof(Program).Assembly]);

var app = builder.Build();
app.UseDefaultCors();
```

| Method | Purpose |
| --- | --- |
| `AddDefaultCors` / `UseDefaultCors` | Registers and applies CORS from `CorsOptions`. In Development and Test, all origins are allowed. |
| `AddCompression` | Enables Gzip and Brotli response compression at the fastest level. |
| `AddCustomVersioning` | Enables API versioning from the `api-version` header, query, or URL. The default version is `1.0`. Sunset is set to 60 days. |
| `AddCustomRateLimit` | Enables a fixed-window rate limiter. Trusts the `X-Forwarded-For` header. |
| `AddCustomProblemDetails(scanAssemblies, configure, useExceptionHandler, useCustomProblemDetailsService)` | Registers RFC 7807 problem details. Both flags default to `true` for the exception handler and `false` for the custom service. |
| `AddMinimalEndpoints` / `MapMinimalEndpoints` | Discovers and maps minimal API endpoints from the given assemblies. |
| `AddModulesServices` / `ConfigureModules` / `MapModulesEndpoints` | Registers and maps modular endpoint groups. |

## Configuration

`CorsOptions` is bound from the `CorsOptions` section and `RateLimitOptions` from the `RateLimitOptions` section. Environment variables use `__`, for example `CorsOptions__AllowedOrigins__0`.

| Property | Default | Purpose |
| --- | --- | --- |
| `CorsOptions:AllowedOrigins` | empty | Allowed origins (outside Development and Test). |
| `CorsOptions:AllowedMethods` | empty | Allowed HTTP methods. |
| `CorsOptions:AllowedHeaders` | empty | Allowed request headers. |
| `RateLimitOptions:Limit` | `0` | Requests allowed per period. |
| `RateLimitOptions:PeriodInMs` | `0` | Period length in milliseconds. |
| `RateLimitOptions:QueueLimit` | `0` | Queued requests beyond the limit. |

```json
{
  "CorsOptions": {
    "AllowedOrigins": ["https://shop.example.com"]
  },
  "RateLimitOptions": {
    "Limit": 100,
    "PeriodInMs": 60000
  }
}
```
