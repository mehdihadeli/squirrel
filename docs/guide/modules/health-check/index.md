# Health Check

`Squirrel.HealthCheck` registers a default set of ASP.NET Core health checks and maps the health endpoints.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddDefaultHealthChecks()` | `IHostApplicationBuilder` | Registers the default checks. |
| `MapDefaultHealthChecks()` | `WebApplication` | Maps the health endpoints. |

## Install

```bash
dotnet add package Squirrel.HealthCheck
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddDefaultHealthChecks();

var app = builder.Build();

app.MapDefaultHealthChecks();

app.Run();
```

## Default checks

All default checks are tagged `live`.

| Check | Notes |
| --- | --- |
| Self | Confirms the process responds. |
| Disk storage | Verifies disk availability. |
| Ping | Network reachability check. |
| Private memory | Degrades when private memory exceeds 512 MB. |
| DNS resolve | Verifies DNS resolution. |

Outside the `Test` environment, the module also adds resource utilization checks (CPU and memory are degraded at 80% and unhealthy at 90%) and an in-memory `AddHealthChecksUI` dashboard.

## Configuration

| Section | Property | Default | Notes |
| --- | --- | --- | --- |
| `HealthCheckOptions` | `RequestTimeoutSecond` | `5` | Maximum time for a health check request. |

The health response is output cached under the policy `HealthChecks`.

## Next steps

- [OpenTelemetry](/guide/modules/opentelemetry) exposes the Prometheus `/metrics` endpoint alongside these health endpoints.
- [Aspire integrations](/guide/modules/aspire-integrations) adds the Health Checks UI resource for local development.
