# Squirrel.AspireIntegrations

AppHost-side extensions that add local infrastructure resources (databases, caches, brokers, and observability tools) to a .NET Aspire application.

## Install

```bash
dotnet add package Squirrel.AspireIntegrations
```

## Register

```csharp
var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddAspirePostgresDatabase("catalogdb");
var redis = builder.AddAspireRedis("cache");
var rabbitmq = builder.AddAspireRabbitmq("messaging");
var jaeger = builder.AddAspireJaeger("traces");

builder.Build().Run();
```

These extensions run on `IDistributedApplicationBuilder` in the AppHost project. They have no options classes.

## Resources

| Category | Extensions |
| --- | --- |
| Databases | `AddAspireMongoDB`, `AddAspirePostgres`, `AddAspirePostgresDatabase`, `AddAspireEventStore` |
| Caching | `AddAspireRedis` |
| Messaging | `AddAspireRabbitmq` |
| Observability | `AddAspireDashboard`, `AddAspireElasticsearch`, `AddAspireGrafana`, `AddAspirePrometheus`, `AddAspireLoki`, `AddAspireTempo`, `AddAspireJaeger`, `AddAspireZipkin`, `AddAspireKibana`, `AddAspireOpenTelemetryCollector` |
| Health | `AddHealthChecksUI` |
| Tooling | `WithSwaggerUI` |

Use these resources only for local development and containerized test environments. Keep production infrastructure configuration separate from the AppHost.
