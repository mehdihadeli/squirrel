---
title: Aspire integrations
description: Aspire AppHost helpers that start PostgreSQL, MongoDB, Redis, EventStoreDB, RabbitMQ and an observability stack (Aspire dashboard, OpenTelemetry collector, Jaeger, Zipkin, Prometheus, Grafana, Loki, Tempo, Elasticsearch, Kibana) for Squirrel services.
---

# Aspire integrations

`Squirrel.AspireIntegrations` adds extension methods for the .NET Aspire AppHost (`IDistributedApplicationBuilder`). Each method starts a container with sensible defaults, or, in publish mode, points to an existing server through a connection string. They are intended for local development and test environments.

## At a glance

- **Package:** `Squirrel.AspireIntegrations`
- **Install:** `dotnet add package Squirrel.AspireIntegrations` (in the AppHost project)
- **Registration:** `builder.AddAspire<Resource>(name, ...)` on `IDistributedApplicationBuilder`
- **Related:** [OpenTelemetry](/guide/modules/opentelemetry), [Health checks](/guide/modules/health-check), [Persistence EF Core Postgres](/guide/modules/persistence-efcore-postgres)

## Common conventions

Almost every helper shares the same leading parameters:

| Parameter | Default | Meaning |
| --- | --- | --- |
| `nameOrConnectionStringName` | required | Resource name, and the connection string name the services receive. |
| `useExistingServerInstance` | `false` | When `true` and the AppHost runs in publish mode, no container is created and `AddConnectionString(name)` is used instead. |
| `proxyEnabled` | `true` | Use Aspire's endpoint proxy. When `false`, the container host port is used directly. |
| `persistenceEnabled` | `false` | Keep data across restarts (persistent lifetime and volumes). |
| `proxyOrContainerHost...Port` | resource default | Fixed port (proxy or container host port, depending on `proxyEnabled`). `null` lets Aspire choose. |

Most resources also offer `WithDataVolume(name?)` and `WithDataBindMount(source)`, and configurable ones `WithConfigBindMount(source)`.

```mermaid
flowchart LR
    AH[AppHost] --> R1[AddAspirePostgres + database]
    AH --> R2[AddAspireRedis]
    AH --> R3[AddAspireEventStore]
    AH --> T[Telemetry: dashboard, collector, Jaeger, Prometheus, Grafana, Loki, Tempo]
    AH --> S1[Service A]
    S1 -->|WithReference| R1
    S1 -->|OTLP| T
```

## Resource reference

| Category | Method | Notes |
| --- | --- | --- |
| PostgreSQL | `AddAspirePostgres(name, useExistingServerInstance, proxyEnabled, persistenceEnabled, proxyOrContainerHostPort, userName, password, initScriptPath)` | Returns a tuple `(postgresResource, applicationBuilder)`. `WithInitScriptBindMount(source)` is available on the server resource. |
| PostgreSQL | `tuple.AddAspirePostgresDatabase(name, databaseName)` | Extension on the tuple above. |
| MongoDB | `AddAspireMongoDB(...)` returns a tuple, then `tuple.AddAspireMongoDatabase(name, databaseName)` | Same pattern as Postgres. |
| Redis | `AddAspireRedis(name, useExistingServerInstance, proxyEnabled, persistenceEnabled, port, password)` | |
| EventStoreDB | `AddAspireEventStore(name, useExistingServerInstance, proxyEnabled, persistenceEnabled, httpPort, tcpPort, runProjections, startStandardProjections, enableInsecureMode, useMemoryDb, logPath)` | Defaults: `runProjections: "All"`, `enableInsecureMode: true`, `useMemoryDb: true`. Also `WithDataVolume`, `WithLogsVolume`. |
| RabbitMQ | `AddAspireRabbitmq(name?, ..., amqpPort, managementPort, pluginsPath, rabbitMqUser, rabbitMqPassword)` | User and password are `IResourceBuilder<ParameterResource>`. `WithPluginsBindMount`. |
| Aspire dashboard | `AddAspireDashboard(name, ..., allowAnonymousAccess = true, dashboardPort, otlpPort)` | Standalone dashboard. |
| OpenTelemetry collector | `AddAspireOpenTelemetryCollector(name, ..., configBindMountPath, pprof, metrics, exporterMetrics, healthCheck, otlpGrpc, otlpHttp, zpages ports, waitForDependencies)` | Provide a config file with `configBindMountPath` or `WithConfigBindMount`. |
| Jaeger | `AddAspireJaeger(name, ..., httpPort, agentPort, collectorPort)` | |
| Zipkin | `AddAspireZipkin(name, ..., port)` | |
| Prometheus | `AddAspirePrometheus(name, ..., configBindMountPath, webPort, enableRemoteWriteReceiver = true)` | |
| Grafana | `AddAspireGrafana(name, ..., port, adminUser = "admin", adminPassword = "admin", plugins, enableTraceQLEditor = true, provisioningPath, dashboardsPath, configPath, waitForDependencies)` | Provisioning, dashboards and config bind mounts. |
| Loki | `AddAspireLoki(name, ..., configBindMountPath, httpPort, grpcPort)` | |
| Tempo | `AddAspireTempo(name, ..., configBindMountPath, httpPort, grpcPort)` | |
| Elasticsearch | `AddAspireElasticsearch(name, ..., httpPort, transportPort, memoryLimitMB = 512, disableSecurity = true, clusterName, nodeName)` | |
| Kibana | `AddAspireKibana(name, elasticsearch, ...)` | The Elasticsearch resource is the second argument. |
| Health Checks UI | `AddHealthChecksUI(name, port?)`, `.WithReference(project, endpointName, probePath)`, `.WithStorageProvider(source, storageProvider = "PostgreSql")` | Feeds service health endpoints. See [Health checks](/guide/modules/health-check). |
| Swagger UI | `project.WithSwaggerUI(documentNames?, path = "swagger/v1/swagger.json", endpointName = "http")` and `endpoints.MapSwaggerUI()` | Adds a Swagger UI command and endpoint for a project. |

> [!NOTE]
> Defaults such as `enableInsecureMode`, `disableSecurity` and default admin credentials are for local development only. Do not run these containers unchanged in shared or production environments.

## Usage scenarios

### 1. Postgres and a database for an API

```csharp
var builder = DistributedApplication.CreateBuilder(args);

var db = builder
    .AddAspirePostgres("postgres", persistenceEnabled: true)
    .AddAspirePostgresDatabase("catalogdb", databaseName: "catalog");

builder.AddProject<Projects.Catalog_Api>("catalog-api").WithReference(db);

builder.Build().Run();
```

Why this configuration: the service receives `ConnectionStrings__catalogdb`. See [Persistence EF Core Postgres](/guide/modules/persistence-efcore-postgres).

### 2. Mongo and Redis for a read-side service

```csharp
var mongo = builder
    .AddAspireMongoDB("mongo")
    .AddAspireMongoDatabase("ordersdb", databaseName: "orders");
var redis = builder.AddAspireRedis("redis");

builder.AddProject<Projects.Orders_Read>("orders-read")
    .WithReference(mongo)
    .WithReference(redis);
```

Why this configuration: see [Mongo](/guide/modules/persistence-mongo) and [Caching](/guide/modules/caching).

### 3. EventStoreDB for event sourcing

```csharp
var es = builder.AddAspireEventStore("eventstore", persistenceEnabled: true, useMemoryDb: false);
builder.AddProject<Projects.Orders>("orders").WithReference(es);
```

Why this configuration: durable local storage. The default `useMemoryDb: true` loses data on restart. See [EventStoreDB](/guide/modules/persistence-eventstoredb).

### 4. Full observability stack

```csharp
var jaeger = builder.AddAspireJaeger("jaeger");
var prometheus = builder.AddAspirePrometheus("prometheus", configBindMountPath: "./config/prometheus.yml");
var loki = builder.AddAspireLoki("loki");
var tempo = builder.AddAspireTempo("tempo");
var grafana = builder.AddAspireGrafana("grafana", waitForDependencies: [prometheus, loki, tempo]);
var collector = builder.AddAspireOpenTelemetryCollector(
    "otel-collector",
    configBindMountPath: "./config/otel-collector.yaml");
```

Why this configuration: services export OTLP to the collector, which fans out to Jaeger, Tempo and Loki. Prometheus scrapes `/metrics`, Grafana reads everything. See [OpenTelemetry](/guide/modules/opentelemetry).

### 5. Lightweight: only the Aspire dashboard

```csharp
builder.AddProject<Projects.Orders>("orders");   // Aspire sets OTEL_EXPORTER_OTLP_ENDPOINT
```

Why this configuration: the built-in dashboard receives telemetry, and no extra containers are needed.

### 6. Elasticsearch and Kibana for Serilog logs

```csharp
var es = builder.AddAspireElasticsearch("elasticsearch", memoryLimitMB: 1024);
builder.AddAspireKibana("kibana", es);
```

Why this configuration: pair with `SerilogOptions__ElasticSearchUrl`, see [Serilog logging](/guide/modules/serilog-logging).

### 7. Health Checks UI

```csharp
var api = builder.AddProject<Projects.Orders>("orders");
builder.AddHealthChecksUI("healthchecks")
    .WithReference(api);
```

Why this configuration: the helper provides `HEALTHCHECKSUI_URLS`, which the health module reads to map the UI feed.

### 8. Use an existing server in publish mode

```csharp
var redis = builder.AddAspireRedis("redis", useExistingServerInstance: true);
```

Why this configuration: in publish mode no container is declared, only a connection string named `redis` that your deployment provides. In run mode the container is still started.

### 9. Fixed ports and no proxy

```csharp
var pg = builder.AddAspirePostgres("postgres", proxyEnabled: false, proxyOrContainerHostPort: 5432);
```

Why this configuration: tools outside Aspire can connect to a known port. Use with care, ports may conflict.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Compile error on `AddAspirePostgresDatabase` | It extends the tuple returned by `AddAspirePostgres`, not the builder. |
| Data gone after restart | `persistenceEnabled` is `false`, or EventStoreDB `useMemoryDb` is `true`. |
| Port already in use | A fixed port with `proxyEnabled: false`. Pass `null` to auto-assign. |
| Service has no connection string in publish mode | `useExistingServerInstance` is `true` and the connection string is not provided by the environment. |
| Collector fails to start | Config file path not found, check `configBindMountPath`. |

## Next steps

- [OpenTelemetry](/guide/modules/opentelemetry)
- [Health checks](/guide/modules/health-check)
- [Persistence EF Core Postgres](/guide/modules/persistence-efcore-postgres)
