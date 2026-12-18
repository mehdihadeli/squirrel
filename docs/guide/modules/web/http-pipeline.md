---
title: CORS, rate limiting, compression and versioning
description: Squirrel.Web helpers for CORS, fixed-window rate limiting, response compression, API versioning and request parsing in an ASP.NET Core service.
---

# CORS, rate limiting, compression and versioning

`Squirrel.Web` ships four small registration helpers for common HTTP pipeline concerns: `AddDefaultCors`, `AddCustomRateLimit`, `AddCompression` and `AddCustomVersioning`. This page documents what each one registers, the options it reads, the middleware you must add yourself, and a set of request helpers in `Squirrel.Web.Extensions`.

## At a glance

- **Package:** `Squirrel.Web`
- **Namespaces:** `Squirrel.Web.Cors`, `Squirrel.Web.RateLimit`, `Squirrel.Web.Extensions`
- **Install:** `dotnet add package Squirrel.Web`
- **Registration methods:** `AddDefaultCors`, `AddCustomRateLimit`, `AddCompression`, `AddCustomVersioning` (all extend `IHostApplicationBuilder`)
- **Pipeline methods:** `UseDefaultCors` (extends `WebApplication`); the rate limiter and compression need the stock ASP.NET Core `UseRateLimiter` and `UseResponseCompression`
- **Options classes:** `Squirrel.Web.Cors.CorsOptions` (section `CorsOptions`), `Squirrel.Web.RateLimit.RateLimitOptions` (section `RateLimitOptions`)

> [!IMPORTANT]
> These methods only register services. None of them adds middleware to the request pipeline, except `UseDefaultCors`. If you skip `app.UseRateLimiter()` or `app.UseResponseCompression()`, the registered services have no effect.

## How the pieces fit in the pipeline

Middleware order matters in ASP.NET Core. A conventional order for a Squirrel service is:

```mermaid
flowchart LR
    A["Request"] --> B["UseExceptionHandler"]
    B --> C["UseResponseCompression"]
    C --> D["UseDefaultCors"]
    D --> E["UseRateLimiter"]
    E --> F["Authentication and authorization"]
    F --> G["Mapped endpoints"]
```

Exception handling goes first so that every later failure becomes a problem details response (see [Exception handling](/guide/modules/web/exception-handling)). CORS goes before the rate limiter so that preflight responses carry the CORS headers. The rate limiter goes before authentication so that unauthenticated floods are rejected cheaply.

## CORS

### What `AddDefaultCors` registers

`AddDefaultCors` chooses a policy by environment:

| Environment | Policy registered | Behavior |
| --- | --- | --- |
| `Development` or the Squirrel test environment | The default policy | `AllowAnyHeader`, `AllowAnyMethod`, `AllowAnyOrigin` |
| Anything else | A named policy `AllowCustomPolicy` | `WithOrigins(CorsOptions.AllowedOrigins)`, `AllowAnyHeader`, `AllowAnyMethod` |

In the non-development branch the method also calls `AddValidationOptions<CorsOptions>()`, which binds the `CorsOptions` section and registers `CorsOptions` as a singleton.

### `CorsOptions`

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `AllowedOrigins` | `string[]` | `[]` | Origins allowed outside development. Used by `WithOrigins`. |
| `AllowedMethods` | `string[]` | `[]` | Declared but not read by `AddDefaultCors`. All methods are allowed. |
| `AllowedHeaders` | `string[]` | `[]` | Declared but not read by `AddDefaultCors`. All headers are allowed. |

> [!NOTE]
> Only `AllowedOrigins` has an effect today. Setting `AllowedMethods` or `AllowedHeaders` does not restrict anything. If you need those restrictions, register your own policy with `AddCors`.

Configuration in `appsettings.Production.json`:

```json
{
  "CorsOptions": {
    "AllowedOrigins": [
      "https://shop.example.com",
      "https://admin.example.com"
    ]
  }
}
```

The same values as environment variables:

```bash
CorsOptions__AllowedOrigins__0=https://shop.example.com
CorsOptions__AllowedOrigins__1=https://admin.example.com
```

### Using the policy

```csharp
var app = builder.Build();

app.UseDefaultCors();
```

`UseDefaultCors` calls `app.UseCors()` when the environment is `Development`, and `app.UseCors("AllowCustomPolicy")` in every other environment.

> [!WARNING]
> `AddDefaultCors` treats the test environment like development, but `UseDefaultCors` only checks for `Development`. In a test environment, `UseDefaultCors` asks for the `AllowCustomPolicy` policy, which was never registered, and requests that pass through CORS can fail. In integration tests either run as `Development` or skip `UseDefaultCors`.

## Rate limiting

### What `AddCustomRateLimit` registers

`AddCustomRateLimit` binds `RateLimitOptions` from the `RateLimitOptions` section and registers a **global fixed-window limiter** partitioned by client IP. It also sets the rejection handler.

- **Partition key:** the first address in the `X-Forwarded-For` header, or the connection's remote IP address, or the literal `N/A` when neither exists.
- **Limiter:** `PermitLimit = Limit`, `Window = PeriodInMs` milliseconds, `QueueLimit = QueueLimit`.
- **Rejection:** status `429 Too Many Requests` written through `IProblemDetailsService`, so the body is `application/problem+json` with the title `Too many requests`.

```mermaid
sequenceDiagram
    participant C as Client
    participant L as Global limiter
    participant P as ProblemDetailsService
    participant E as Endpoint
    C->>L: Request (client IP)
    alt Window has free permits
        L->>E: Forward
        E-->>C: Response
    else Limit reached and queue full
        L->>P: OnRejected
        P-->>C: 429 problem details
    end
```

### `RateLimitOptions`

| Property | Type | Default | Purpose | Environment variable |
| --- | --- | --- | --- | --- |
| `Limit` | `int` | `0` | Permits allowed per window per client IP | `RateLimitOptions__Limit` |
| `PeriodInMs` | `double` | `0` | Window length in milliseconds | `RateLimitOptions__PeriodInMs` |
| `QueueLimit` | `int` | `0` | Requests that may wait for the next window instead of being rejected | `RateLimitOptions__QueueLimit` |

The options are bound with `BindOptions`, so a missing section leaves every value at `0`. A window of zero length is not a meaningful limiter configuration; always set all three values explicitly.

```json
{
  "RateLimitOptions": {
    "Limit": 100,
    "PeriodInMs": 60000,
    "QueueLimit": 0
  }
}
```

Enable the middleware:

```csharp
builder.AddCustomRateLimit();
builder.AddCustomProblemDetails([typeof(Program).Assembly]);

var app = builder.Build();

app.UseExceptionHandler();
app.UseRateLimiter();
```

> [!IMPORTANT]
> The client IP comes from `X-Forwarded-For` without any trust check. Any client can send that header and choose its own partition key. Only rely on this limiter behind a reverse proxy that overwrites the header, or configure forwarded headers middleware so the header is validated first.

> [!NOTE]
> Options are read once at startup. Changing the configuration at runtime does not change the active limiter.

## Response compression

`AddCompression` calls `AddResponseCompression` with `EnableForHttps = true` and sets both `GzipCompressionProviderOptions.Level` and `BrotliCompressionProviderOptions.Level` to `CompressionLevel.Fastest`. It has no configuration section.

```csharp
builder.AddCompression();

var app = builder.Build();
app.UseResponseCompression();
```

> [!WARNING]
> `EnableForHttps = true` enables compression for HTTPS responses. If you return responses that mix secrets with attacker-controlled input, review the BREACH attack class before keeping it on. See the Microsoft Learn article on response compression middleware in ASP.NET Core.

## API versioning

### What `AddCustomVersioning` registers

`AddCustomVersioning` calls `AddApiVersioning` (package `Asp.Versioning.Http`) and `AddApiExplorer` (package `Asp.Versioning.Mvc.ApiExplorer`), and then `EnableApiVersionBinding`.

| Setting | Value |
| --- | --- |
| `ReportApiVersions` | `true` (adds `api-supported-versions` and `api-deprecated-versions` response headers) |
| `ApiVersionReader` | Header `api-version`, query string (default parameter name), and URL segment, combined |
| `AssumeDefaultVersionWhenUnspecified` | `true` |
| `DefaultApiVersion` | `1.0` |
| Sunset policy | Sunset in 0.9, effective 60 days after process start, link `policy.html`, title `Versioning Policy`, type `text/html` |
| API explorer `GroupNameFormat` | `'v'VVV` (for example `v1`) |
| API explorer `SubstituteApiVersionInUrl` | `true` |

A client can then ask for a version in any of three ways:

```bash
curl -H "api-version: 1.0" https://localhost:5001/api/v1/orders
curl "https://localhost:5001/api/v1/orders?api-version=1.0"
curl https://localhost:5001/api/v1/orders
```

The third form uses the URL segment. The explicit header and query string readers take effect for routes that do not carry the version in the path.

> [!NOTE]
> The sunset policy has a hard-coded date relative to the process start time, and the link is the relative value `policy.html`. If you ship a real deprecation policy, copy the method into your service and set your own dates, or register `AddApiVersioning` yourself.

`AddCustomVersioning` has no options. For how endpoints use the version set, see [Minimal endpoints](/guide/modules/web/endpoints).

## Request helpers

`Squirrel.Web.Extensions` also contains small helpers used by endpoint and client code.

| Type | Member | Purpose |
| --- | --- | --- |
| `HeaderDictionaryExtensions` | `All<T>(key)` | Reads every header value as `T`, skipping values that fail conversion |
| `HeaderDictionaryExtensions` | `Get<T>(key, default, ParameterPick)` | Returns the first or last converted value, or the default |
| `QueryCollectionExtensions` | `All<T>(key)`, `Get<T>(key, default, ParameterPick)`, `GetCollection<T>(key, default)` | Same idea for query strings. `GetCollection` also accepts JSON values |
| `HttpResponseMessageExtensions` | `EnsureSuccessStatusCodeWithDetailAsync()` | Throws `Squirrel.Core.Exception.HttpResponseException` with the response body and status code instead of a bare `HttpRequestException` |
| `ParameterPick` | `First`, `Last` | Selects which value `Get` returns |

```csharp
using Squirrel.Web.Extensions;

app.MapGet("/search", (HttpContext context) =>
{
    var tags = context.Request.Query.All<string>("tag").ToList();
    var page = context.Request.Query.Get("page", 1);
    var tenant = context.Request.Headers.Get("x-tenant-id", "default", ParameterPick.Last);

    return Results.Ok(new { tags, page, tenant });
});
```

## Usage scenarios

### Local development with everything open

Use this on a developer machine. CORS is open to any origin, no rate limit, no compression.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddDefaultCors();
builder.AddCustomVersioning();

var app = builder.Build();

app.UseExceptionHandler();
app.UseDefaultCors();
```

Why this configuration: in `Development` the policy allows any origin, header and method, so a front end on another port works without configuration. Rate limiting is left out so debugging sessions are not interrupted.

### Public API behind a reverse proxy

Use this when the service sits behind a gateway that overwrites `X-Forwarded-For`.

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly]);
builder.AddDefaultCors();
builder.AddCustomRateLimit();
builder.AddCompression();
builder.AddCustomVersioning();

var app = builder.Build();

app.UseExceptionHandler();
app.UseResponseCompression();
app.UseDefaultCors();
app.UseRateLimiter();
```

```bash
ASPNETCORE_ENVIRONMENT=Production
CorsOptions__AllowedOrigins__0=https://shop.example.com
RateLimitOptions__Limit=100
RateLimitOptions__PeriodInMs=60000
RateLimitOptions__QueueLimit=0
```

Why this configuration: 100 requests per minute per client, no queue, so excess requests get an immediate `429`. Compression cuts payload size for JSON lists.

### Strict internal API with a request queue

Use this for a service called by a small set of trusted clients, where a short burst should wait rather than fail.

```json
{
  "CorsOptions": { "AllowedOrigins": ["https://backoffice.internal.example.com"] },
  "RateLimitOptions": { "Limit": 20, "PeriodInMs": 1000, "QueueLimit": 10 }
}
```

Why this configuration: 20 requests per second per client, and up to 10 extra requests wait for the next window instead of being rejected. The trade-off is higher latency during bursts and held connections while requests wait.

### Integration tests

Use `WebApplicationFactory` with the `Development` environment so CORS uses the default policy and `UseDefaultCors` matches `AddDefaultCors`.

```csharp
public class ApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseEnvironment("Development")
            .UseSetting("RateLimitOptions:Limit", "1000")
            .UseSetting("RateLimitOptions:PeriodInMs", "1000")
            .UseSetting("RateLimitOptions:QueueLimit", "0");
}
```

Why this configuration: it avoids the environment mismatch described in the CORS warning, and a high limit keeps the limiter from interfering with test runs.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Browser blocks calls in production | `CorsOptions__AllowedOrigins__0` is missing or does not match the exact origin, including scheme and port |
| Compression or rate limit has no effect | The matching `Use...` middleware call is missing from `Program.cs` |
| Every client appears to share one limit | No `X-Forwarded-For` and no remote IP, so all requests use the `N/A` partition |
| One client can bypass the limiter | `X-Forwarded-For` is not controlled by a trusted proxy |
| `api-version` header ignored | The route already has a version segment, or `AddCustomVersioning` was not called |

## Next steps

- [Exception handling and problem details](/guide/modules/web/exception-handling) explains the `429` body and the other error responses.
- [Minimal endpoints](/guide/modules/web/endpoints) shows versioned route groups.
- [Modules and the gateway](/guide/modules/web/modules) covers loading several modules into one host.
- [Configuration](/guide/configuration) describes how option sections map to environment variables.
