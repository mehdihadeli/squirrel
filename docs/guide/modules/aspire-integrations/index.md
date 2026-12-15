# Aspire integrations

`Squirrel.AspireIntegrations` provides Aspire app host helpers that start the infrastructure your services need during local development: databases, message brokers, telemetry backends, and dashboards.

## Install

```bash
dotnet add package Squirrel.AspireIntegrations
```

## Available resources

| Category | Methods |
| --- | --- |
| Databases | `AddAspirePostgresDatabase`, `AddAspireMongoDatabase`, `AddAspireEventStore`, `AddAspireRedis` |
| Messaging | `AddAspireRabbitmq` |
| Telemetry | `AddAspireDashboard`, `AddAspireOpenTelemetryCollector`, `AddAspireJaeger`, `AddAspireZipkin`, `AddAspirePrometheus`, `AddAspireGrafana`, `AddAspireLoki`, `AddAspireTempo` |
| Search and logs | `AddAspireElasticsearch`, `AddAspireKibana` |
| Health | `AddHealthChecksUI` |
| Web | `MapSwaggerUI` on `IEndpointRouteBuilder` |

Each `Add...` method returns an `IResourceBuilder` that you chain into your app host.

## Use

```csharp
var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddAspirePostgresDatabase("pg-catalogsdb");
var rabbit = builder.AddAspireRabbitmq("rabbitmq");

builder.AddProject<Projects.Catalog_Api>("catalog-api")
       .WithReference(postgres)
       .WithReference(rabbit);

builder.Build().Run();
```

Check the method parameters in the `Squirrel.AspireIntegrations` source before use, because each resource takes its own options.

## Next steps

- [Persistence EF Core Postgres](/guide/modules/persistence-efcore-postgres) for a database that Aspire can provision.
- [OpenTelemetry](/guide/modules/opentelemetry) for exporting telemetry to the dashboards listed above.
- [Health Check](/guide/modules/health-check) for the Health Checks UI.
