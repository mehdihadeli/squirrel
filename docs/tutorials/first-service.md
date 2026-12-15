# Build your first service

This tutorial sets up a web host with the Squirrel foundation: core services, health checks, and OpenTelemetry.

## 1. Add the packages

```bash
dotnet add package Squirrel.CoreKit
dotnet add package Squirrel.HealthCheck
dotnet add package Squirrel.OpenTelemetry
```

## 2. Register the services

Replace `Program.cs`:

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.AddDefaultHealthChecks();
builder.AddDefaultOpenTelemetry();

var app = builder.Build();

app.MapDefaultHealthChecks();
app.MapDefaultOpenTelemetry();

app.Run();
```

- `AddCoreServices()` registers the command and query buses, messaging, and the default serializer. See [Core](/guide/modules/core).
- `AddDefaultHealthChecks()` adds the default `live` checks. See [Health checks](/guide/modules/health-check).
- `AddDefaultOpenTelemetry()` configures tracing and metrics. See [OpenTelemetry](/guide/modules/opentelemetry).

## 3. Configure the service name

Add the service name that OpenTelemetry reports to `appsettings.json`:

```json
{
  "OpenTelemetryOptions": {
    "ServiceName": "my-first-service"
  }
}
```

The same value can come from the environment variable `OpenTelemetryOptions__ServiceName`.

## 4. Run it

```bash
dotnet run
```

Open `/health` and `/alive`, mapped by `MapDefaultHealthChecks()`, to confirm the host is up. With the default `UsePrometheusExporter` setting, `MapDefaultOpenTelemetry()` also exposes `/metrics`.

## Next steps

- Add HTTP features such as CORS, versioning, and rate limiting with [Web](/guide/modules/web).
- Continue with [Cache a query](/tutorials/query-caching).
