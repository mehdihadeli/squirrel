# Squirrel.HealthCheck

Default ASP.NET Core health checks with `/health` and `/alive` endpoints.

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
```

`AddDefaultHealthChecks` takes the builder only. `MapDefaultHealthChecks` must be called after `AddDefaultHealthChecks`.

| Endpoint | Checks | Purpose |
| --- | --- | --- |
| `/health` | All registered checks | Readiness. |
| `/alive` | Checks tagged `live` | Liveness. |

Add checks for databases, brokers, and external systems with their own health-check packages. Those checks run on `/health` automatically once they are registered.

## Configuration

`HealthCheckOptions` is bound from the `HealthCheckOptions` section. Environment variables use `__`, for example `HealthCheckOptions__RequestTimeoutSecond`.

| Property | Default | Purpose |
| --- | --- | --- |
| `RequestTimeoutSecond` | `5` | Timeout for each health check request. |
| `ExpireAfterSecond` | `5` | How long a health check result is cached. |

```json
{
  "HealthCheckOptions": {
    "RequestTimeoutSecond": 5,
    "ExpireAfterSecond": 5
  }
}
```
