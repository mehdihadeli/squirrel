---
title: Observability
description: How logs, traces, metrics and health checks fit together in a Squirrel service, which modules provide each signal, and how to send them to local tools and production backends.
---

# Observability

Observability answers "what is the system doing and why" through logs, traces, metrics and health checks. A catalog service can export telemetry through an OpenTelemetry Collector, which routes each signal to the appropriate backend.

| Signal | Question | Module | Output |
| --- | --- | --- | --- |
| Logs | What happened? | [OpenTelemetry](/guide/modules/opentelemetry) | OTLP via the Collector to Loki |
| Traces | Where did the time go across services? | [OpenTelemetry](/guide/modules/opentelemetry) | OTLP, Jaeger, Zipkin |
| Metrics | How much and how often? | [OpenTelemetry](/guide/modules/opentelemetry), [Core diagnostics](/guide/modules/core/diagnostics) | Prometheus, OTLP |
| Health | Can it serve traffic? | [Health checks](/guide/modules/health-check) | `/alive`, `/health` |

```mermaid
flowchart LR
    SVC[Service] -->|OTLP| COL[OpenTelemetry collector]
    SVC -->|/metrics| PROM[Prometheus]
    COL --> TRACES[Jaeger / Tempo / Zipkin]
    COL --> LOGS[Loki]
    PROM --> GR[Grafana]
    TRACES --> GR
    LOGS --> GR
    ORCH[Kubernetes] -->|/alive /health| SVC
```

## Wiring it up

```csharp
builder.AddCoreServices();
builder.AddDefaultOpenTelemetry();
builder.AddDefaultHealthChecks();

var app = builder.Build();
app.MapDefaultHealthChecks();
app.MapDefaultOpenTelemetry();
```

Set one shared name in configuration so Squirrel's own activities and meters are exported:

```json
{
  "InstrumentationName": "orders-service",
  "OpenTelemetryOptions": { "ServiceName": "orders-service" }
}
```

## What Squirrel instruments for you

- **Commands, queries and events** get activities and metrics through the Core diagnostics pipeline behaviors (when registered), see [Core diagnostics](/guide/modules/core/diagnostics).
- **HTTP, gRPC, EF Core, Npgsql** through OpenTelemetry instrumentation.
- **Health**: adapters register their own checks (for example EventStoreDB and Redis), tagged `live`.

## Correlation

Squirrel carries message metadata through its messaging infrastructure. OpenTelemetry log records emitted while an activity is active can contain trace and span identifiers; inspect the exported records and backend configuration to confirm correlation for your workflow. Serilog is optional. See [Core messaging](/guide/modules/core/messaging).

## Environments

| Environment | Recommended setup |
| --- | --- |
| Local, Aspire | Aspire dashboard through `OTEL_EXPORTER_OTLP_ENDPOINT` |
| Local, compose | Collector, Jaeger, Prometheus, Grafana via [Aspire integrations](/guide/modules/aspire-integrations) |
| Tests | `Test` environment, exporters disabled |
| Production | Collector or vendor OTLP endpoint, Prometheus scrape or OTLP metrics |

## Practices

- Log structured properties, not interpolated strings.
- Never log secrets or personal data. Remember that the email sender logs message bodies, see [Email](/guide/modules/email).
- Exclude noisy endpoints, as health endpoints are excluded from traces.
- Sample traces in production. All traces are sampled only in Development.
- Alert on symptoms (latency, error rate), use traces to find causes.

## Usage scenarios

### 1. Developer laptop

Aspire app host plus the default dashboard. No configuration needed.

### 2. Self-hosted stack

Collector to Jaeger and Loki, Prometheus scraping `/metrics`, Grafana dashboards.

### 3. Console only

`OpenTelemetryOptions__UseConsoleExporter=true`.

### 4. Kubernetes

Probes on `/alive` and `/health`, OTLP to a cluster collector, logs to stdout.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| No traces | Environment is `Test`, or no exporter configured. |
| Duplicate telemetry | The OTLP environment variable registers two exporters, or multiple Collector endpoints are enabled. See the OpenTelemetry page. |
| Logs not correlated | Check that an activity is active when the log is written and that trace identifiers reach the backend. |
| `/health` slow | Dependency checks run on each request, use the output cache middleware. |

## Next steps

- [OpenTelemetry](/guide/modules/opentelemetry)
- [Collector and Loki tutorial](/tutorials/observability)
- [Serilog logging](/guide/modules/serilog-logging)
- [Health checks](/guide/modules/health-check)
- [Aspire integrations](/guide/modules/aspire-integrations)
