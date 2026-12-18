---
title: Add observability
description: Send catalog service logs through OpenTelemetry Collector to Loki, inspect them in Grafana, and understand trace, metrics and deployment options.
---

# Add observability

Build a local observability path inspired by the Food Delivery Catalogs service: a product request writes a structured log, Squirrel exports it using OpenTelemetry, the Collector batches it, and Loki stores it for Grafana. This is a reduced, standalone example, not a copy of the full Food Delivery deployment.

```mermaid
flowchart LR
    CLIENT[HTTP client] --> API[Catalogs API]
    API -->|OTLP gRPC| COL[OpenTelemetry Collector]
    COL -->|OTLP HTTP logs| LOKI[Loki]
    COL -->|traces and metrics| DEBUG[Collector debug exporter]
    GRAFANA[Grafana Explore] --> LOKI
```

The original Catalogs collector also forwards signals to other backends, including Tempo and Prometheus. This example deliberately uses the debug exporter for traces and metrics; it does not persist them.

## 1. Create a local stack

Prerequisites: .NET SDK 10, access to the Squirrel packages and Docker Compose. Create a directory for these three files. The stack is for local development only; it has no TLS or Loki authentication.

`compose.yaml`:

```yaml
services:
  otel-collector:
    image: otel/opentelemetry-collector-contrib:0.121.0
    command: ["--config=/etc/otelcol-contrib/config.yaml"]
    volumes:
      - ./collector.yaml:/etc/otelcol-contrib/config.yaml:ro
    ports:
      - "127.0.0.1:4317:4317"
    depends_on:
      - loki

  loki:
    image: grafana/loki:3.4.2
    command: ["-config.file=/etc/loki/config.yaml"]
    volumes:
      - ./loki.yaml:/etc/loki/config.yaml:ro

  grafana:
    image: grafana/grafana:11.6.0
    ports:
      - "127.0.0.1:3000:3000"
    depends_on:
      - loki
```

`collector.yaml`:

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
processors:
  batch: {}
exporters:
  debug:
    verbosity: basic
  otlphttp/loki:
    endpoint: http://loki:3100/otlp
service:
  pipelines:
    logs:
      receivers: [otlp]
      processors: [batch]
      exporters: [otlphttp/loki]
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [debug]
    metrics:
      receivers: [otlp]
      processors: [batch]
      exporters: [debug]
```

The receiver accepts OTLP gRPC from the host. The logs pipeline batches records and sends them to Loki's native OTLP endpoint. `loki` is a Compose DNS name: `localhost` inside the Collector would refer to the Collector itself. The Collector appends the signal-specific path to the configured endpoint.

`loki.yaml`:

```yaml
auth_enabled: false
server:
  http_listen_port: 3100
common:
  instance_addr: 127.0.0.1
  path_prefix: /tmp/loki
  storage:
    filesystem:
      chunks_directory: /tmp/loki/chunks
      rules_directory: /tmp/loki/rules
  replication_factor: 1
  ring:
    kvstore:
      store: inmemory
schema_config:
  configs:
    - from: 2020-05-15
      store: tsdb
      object_store: filesystem
      schema: v13
      index:
        prefix: index_
        period: 24h
limits_config:
  allow_structured_metadata: true
```

This follows the Catalogs local Loki configuration: filesystem storage, a single-node ring, TSDB schema v13 and structured metadata for native OTLP ingestion. No volume is configured, so data is disposable.

Start the stack from the directory containing the files:

```bash
docker compose up -d
docker compose ps
```

## 2. Create the catalog API

In a separate directory, create an ASP.NET Core web application and add the packages:

```bash
dotnet new web -n CatalogObservability
cd CatalogObservability
dotnet add package Squirrel.CoreKit
dotnet add package Squirrel.OpenTelemetry
dotnet add package Squirrel.HealthCheck
```

Replace the application's `Program.cs`:

```csharp
using Squirrel.Core.Extensions;
using Squirrel.HealthCheck;
using Squirrel.OpenTelemetry.Extensions;

var builder = WebApplication.CreateBuilder(args);
builder.AddCoreServices();
builder.AddDefaultOpenTelemetry();
builder.AddDefaultHealthChecks();

var app = builder.Build();
app.MapDefaultHealthChecks();
app.MapDefaultOpenTelemetry();
app.MapGet("/products/{productId:guid}", (Guid productId, ILogger<Program> logger) =>
{
    logger.LogInformation("Looking up catalog product {ProductId}", productId);
    return Results.Ok(new { productId, name = "Sample product" });
});
app.Run();
```

The endpoint is a demonstration, not the Catalogs application's actual product lookup or a database implementation. The structured `ProductId` property makes individual requests searchable without string interpolation. Squirrel adds the OpenTelemetry logging provider; no Serilog package or sink is needed.

## 3. Configure Squirrel

Add these settings to the application's `appsettings.json`:

```json
{
  "InstrumentationName": "food-delivery.catalogs",
  "OpenTelemetryOptions": {
    "ServiceName": "catalogs",
    "UsePrometheusExporter": true,
    "OpenTelemetryCollectorOptions": {
      "Enabled": true,
      "OTLPGrpcExporterEndpoint": "http://localhost:4317",
      "OTLPHttpExporterEndpoint": ""
    }
  }
}
```

`InstrumentationName` selects Squirrel's activity source and meter; `ServiceName` identifies the service in exported telemetry. The Collector endpoint uses `localhost` because the API runs on the host. If the API runs inside the same Compose network, use `http://otel-collector:4317` instead.

The empty HTTP endpoint prevents Squirrel from registering a second Collector exporter alongside gRPC. Also unset `OTEL_EXPORTER_OTLP_ENDPOINT` and omit other nested exporter sections for this example: Squirrel's current implementation may otherwise register duplicate exporters. The Catalogs sample uses `OTLPGrpExporterEndpoint` in its settings; Squirrel's current option is spelled `OTLPGrpcExporterEndpoint`.

## 4. Generate and inspect telemetry

Start the API on a known port:

```bash
dotnet run --urls http://localhost:5000
```

In another terminal:

```bash
curl http://localhost:5000/products/11111111-1111-1111-1111-111111111111
curl http://localhost:5000/health
curl http://localhost:5000/metrics
```

Open `http://localhost:3000`, sign in to Grafana, add a Loki data source with URL `http://loki:3100`, and select **Explore**. Query:

```logql
{service_name="catalogs"} |= "Looking up catalog product"
```

The Loki URL is resolved by Grafana inside Compose, not by your browser. The service name becomes a Loki label under the default OTLP mapping. Expand a record to inspect its fields; an active request trace can also provide trace and span identifiers. For traces and metrics in this minimal stack, inspect `docker compose logs otel-collector` from the stack directory. `/metrics` exposes application metrics separately for a Prometheus scraper.

## 5. Adapt for a real deployment

| Need | Approach |
| --- | --- |
| Persist traces | Add Tempo or Jaeger and a Collector trace exporter, as in the Catalogs collector configuration. |
| Query metrics | Add Prometheus scraping the API or configure a Collector metrics exporter and backend. |
| Run the API in Compose | Put it on the same network and use `http://otel-collector:4317`. |
| Run with Aspire | Aspire may inject `OTEL_EXPORTER_OTLP_ENDPOINT`; review the duplicate exporter warning before combining it with nested settings. |
| Production | Use authenticated, encrypted endpoints, persistent storage, retention, access controls and secret management; review sensitive log fields and SQL spans. |

The supplied Food Delivery Compose file refers to a different collector configuration and does not define Loki or Tempo. Do not assume it alone starts this pipeline. Its larger Collector config also references optional services and environment variables; enable only the exporters backed by services you actually run.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No logs in Explore | Generate a request, check Collector and Loki logs, and verify the data source URL and time range. |
| No telemetry from the API | Check the Collector gRPC port, endpoint, environment and that the application is not running in `Test`. |
| Duplicate logs | Remove `OTEL_EXPORTER_OTLP_ENDPOINT` and other exporter options; keep the HTTP Collector endpoint empty. |
| Grafana cannot connect | Use `http://loki:3100` as its data source URL, not `localhost`. |
| Loki rejects OTLP records | Check structured metadata and the active TSDB v13 schema. |

Stop the local stack with `docker compose down` from its directory.

## Next steps

- [OpenTelemetry module and exporter options](/guide/modules/opentelemetry)
- [Observability concepts](/guide/concepts/observability)
- [Collector configuration](https://opentelemetry.io/docs/collector/configuration/)
- [Sending OpenTelemetry logs to Loki](https://grafana.com/docs/loki/latest/send-data/otel/)
