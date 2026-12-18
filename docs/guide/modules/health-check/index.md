---
title: Health checks
description: Default liveness and readiness endpoints for Squirrel services, with cached responses, request timeouts, the Health Checks UI feed and how other modules add their own checks.
---

# Health checks

`Squirrel.HealthCheck` registers a default set of ASP.NET Core health checks and maps the `/health` and `/alive` endpoints, following the .NET Aspire service-defaults pattern. Other Squirrel modules (Redis, EventStoreDB, Postgres and so on) add their own checks to the same registry.

## At a glance

- **Package:** `Squirrel.HealthCheck`
- **Namespace:** `Squirrel.HealthCheck`
- **Install:** `dotnet add package Squirrel.HealthCheck`
- **Registration:** `builder.AddDefaultHealthChecks()` and `app.MapDefaultHealthChecks()`
- **Options:** `HealthCheckOptions` (section `HealthCheckOptions`)
- **Related:** [OpenTelemetry](/guide/modules/opentelemetry), [Aspire integrations](/guide/modules/aspire-integrations), [Web](/guide/modules/web)

## Registration

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.AddDefaultHealthChecks();

var app = builder.Build();

app.MapDefaultHealthChecks();

app.Run();
```

| Method | Target | Purpose |
| --- | --- | --- |
| `AddDefaultHealthChecks()` | `IHostApplicationBuilder` | Registers checks, a request-timeout policy and an output-cache policy named `HealthChecks`. |
| `MapDefaultHealthChecks()` | `WebApplication` | Maps the endpoints with that timeout and cache policy. |

> [!IMPORTANT]
> The module registers the policies and attaches them to the endpoints (`CacheOutput` and `WithRequestTimeout`), but nothing in the Squirrel source calls `app.UseOutputCache()` or `app.UseRequestTimeouts()`. ASP.NET Core requires those middlewares for the policies to take effect. If you need the caching and timeout, add both calls yourself before `MapDefaultHealthChecks()`. Verify with your target framework version, because the middleware requirement for endpoint metadata can differ.

## Endpoints

| Path | Checks that run | Use |
| --- | --- | --- |
| `/health` | All registered checks | Readiness: can the service accept traffic. |
| `/alive` | Only checks tagged `live` | Liveness: is the process responding. |
| Path from `HEALTHCHECKSUI_URLS` (for example `/healthz`) | All checks, with the Health Checks UI JSON writer | Feed for the Health Checks UI dashboard. Restricted by host. |

```mermaid
flowchart LR
    K[Orchestrator / load balancer] -->|/alive| L[live-tagged checks]
    K -->|/health| A[all checks]
    UI[Health Checks UI] -->|/healthz host-restricted| A
```

## Default checks

| Check | Tag | Notes |
| --- | --- | --- |
| `self` | `live` | Always healthy while the process responds. |
| Disk storage | `live` | Default disk options. |
| Ping | `live` | Default ping options. |
| Private memory | `live` | Unhealthy above 512 MB of private memory. |
| DNS resolve | `live` | Default DNS options. |
| Resource utilization | none | Skipped in the `Test` environment. CPU and memory: degraded at 80%, unhealthy at 90%. |

Outside the `Test` environment, the module also calls `AddHealthChecksUI().AddInMemoryStorage()`.

> [!NOTE]
> Because the resource utilization check has no `live` tag, it only affects `/health`, not `/alive`. Checks added by other modules are usually tagged `live`, for example the Redis and EventStoreDB checks.

## Options

| Setting | Env variable | Default | Effect |
| --- | --- | --- | --- |
| `HealthCheckOptions:RequestTimeoutSecond` | `HealthCheckOptions__RequestTimeoutSecond` | `5` | Request timeout policy for health endpoints. |
| `HealthCheckOptions:ExpireAfterSecond` | `HealthCheckOptions__ExpireAfterSecond` | `5` | Output cache lifetime for health responses. |
| `HEALTHCHECKSUI_URLS` | `HEALTHCHECKSUI_URLS` | none | Semicolon-separated absolute URLs such as `http://localhost:12345/healthz`. Maps the UI feed endpoint, allowed only for the listed hosts. |

## Usage scenarios

### 1. Defaults for an API behind a load balancer

```csharp
builder.AddDefaultHealthChecks();
// ...
app.MapDefaultHealthChecks();
```

Why this configuration: point the liveness probe to `/alive` and the readiness probe to `/health`.

### 2. Kubernetes probes

```yaml
livenessProbe:
  httpGet: { path: /alive, port: 8080 }
readinessProbe:
  httpGet: { path: /health, port: 8080 }
```

Why this configuration: a failing dependency (for example Redis) removes the pod from rotation through `/health` without restarting it, while `/alive` stays healthy.

### 3. Tune timeout and caching

```bash
HealthCheckOptions__RequestTimeoutSecond=2
HealthCheckOptions__ExpireAfterSecond=15
```

Why this configuration: probes arrive often. A longer cache protects slow dependencies, and a short timeout fails fast. Remember to add `UseOutputCache` and `UseRequestTimeouts` (see the note above).

### 4. Health Checks UI during local development

```bash
HEALTHCHECKSUI_URLS=http://localhost:5051/healthz;http://host.docker.internal:5051/healthz
```

Why this configuration: the Aspire AppHost helper `AddHealthChecksUI` sets this variable for referenced projects. See [Aspire integrations](/guide/modules/aspire-integrations).

### 5. Add your own check

```csharp
builder.AddDefaultHealthChecks();
builder.Services.AddHealthChecks()
    .AddCheck<PaymentGatewayCheck>("payment-gateway", tags: ["live"]);
```

Why this configuration: `AddHealthChecks()` returns the same registry, so your check appears in `/health` (and in `/alive` with the `live` tag).

### 6. Test environment

Set `ASPNETCORE_ENVIRONMENT=Test`. Why this configuration: resource utilization and the Health Checks UI registration are skipped, which avoids flaky CPU-based checks in CI.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `/health` returns 404 | `MapDefaultHealthChecks()` was not called, or called before routing is set up. |
| Response never cached or never times out | `UseOutputCache` and `UseRequestTimeouts` middleware are missing. |
| Degraded on a busy container | The CPU or memory threshold is above 80%. |
| UI endpoint returns 404 | `HEALTHCHECKSUI_URLS` is unset, or the request host does not match the configured authority. |
| Exception at startup about URL | An entry in `HEALTHCHECKSUI_URLS` is not an absolute URI. |

## Next steps

- [OpenTelemetry](/guide/modules/opentelemetry) for metrics and traces.
- [Aspire integrations](/guide/modules/aspire-integrations) for the Health Checks UI resource.
- [Web](/guide/modules/web) for the HTTP pipeline.
