---
title: OpenTelemetry
description: Traces, metrics and logs for Squirrel services with OTLP, Aspire dashboard, Jaeger, Zipkin, Prometheus, Grafana and console exporters, plus configuration, scenarios and known gaps.
---

# OpenTelemetry

`Squirrel.OpenTelemetry` configures OpenTelemetry tracing, metrics and logging for a service with one call, and chooses exporters from configuration. It also adds log enrichment and redaction, excludes the health endpoints from traces, and can map the Prometheus scraping endpoint.

## At a glance

- **Package:** `Squirrel.OpenTelemetry`
- **Namespaces:** `Squirrel.OpenTelemetry`, `Squirrel.OpenTelemetry.Extensions`
- **Install:** `dotnet add package Squirrel.OpenTelemetry`
- **Registration:** `builder.AddDefaultOpenTelemetry(configure)` and `app.MapDefaultOpenTelemetry()`
- **Options:** `OpenTelemetryOptions` (section `OpenTelemetryOptions`)
- **Key types:** `OpenTelemetryOptionsConfigurator`, `ApplicationEnricher`, `FixHttpRouteProcessor`
- **Related:** [Core diagnostics](/guide/modules/core/diagnostics), [Serilog logging](/guide/modules/serilog-logging), [Health checks](/guide/modules/health-check), [Aspire integrations](/guide/modules/aspire-integrations)

## Registration

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.AddDefaultOpenTelemetry();

var app = builder.Build();
app.MapDefaultOpenTelemetry();
app.Run();
```

Customize providers with the configurator:

```csharp
builder.AddDefaultOpenTelemetry(otel => otel
    .ConfigureTracing(t => t.AddSource("Orders.Billing"))
    .ConfigureMetrics(m => m.AddMeter("Orders.Billing")));
```

| Method | Purpose |
| --- | --- |
| `ConfigureTracing(Action<TracerProviderBuilder>)` | Extra tracing configuration. Stored once, so a second call replaces the first. |
| `ConfigureMetrics(Action<MeterProviderBuilder>)` | Extra metrics configuration. Same rule. |

## What gets configured

```mermaid
flowchart TB
    APP[Your service] --> T[Tracing]
    APP --> M[Metrics]
    APP --> L[Logging]
    T --> X1[ASP.NET Core, HttpClient, gRPC, EF Core, Npgsql]
    T --> X2[Source: InstrumentationName]
    M --> Y1[ASP.NET Core, HttpClient, process, runtime]
    M --> Y2[Meter: InstrumentationName]
    T & M & L --> EXP{{Exporters from options}}
    EXP --> O[OTLP: Aspire / collector / OTEL env]
    EXP --> P[Prometheus /metrics]
    EXP --> J[Jaeger OTLP, Zipkin]
    EXP --> G[Grafana]
    EXP --> C[Console]
```

| Signal | Instrumentation |
| --- | --- |
| Traces | Source named by `InstrumentationName`, ASP.NET Core (exceptions recorded, `/health` and `/alive` excluded), gRPC client, HttpClient (exceptions recorded), EF Core (statement text recorded), Npgsql, and a processor that rewrites server span names and `http.route` to `METHOD path`. |
| Metrics | Meter named by `InstrumentationName`, ASP.NET Core, HttpClient, process, runtime, and explicit histogram buckets for `http.server.request.duration`. |
| Logs | OpenTelemetry logging provider with scopes, formatted messages and parsed state. Enrichment (application name, build version, deployment ring, environment, machine name, user id) and redaction are enabled. |

The instrumentation name comes from the configuration key `InstrumentationName` (see [Core diagnostics](/guide/modules/core/diagnostics)) and falls back to `default-instrumentation`. Use the same value for `AddCoreServices` diagnostics so Squirrel's own activities and meters are exported.

In the Development environment all traces are sampled (`AlwaysOnSampler`) and a trace-based log sampler is added. In the `Test` environment no exporter is registered at all.

> [!NOTE]
> OpenTelemetry logging works with the default .NET logging providers. With Serilog, enable `writeToProviders` so logs still reach the OpenTelemetry provider, see [Serilog logging](/guide/modules/serilog-logging).

## Options

All keys sit under `OpenTelemetryOptions`. Use `__` for environment variables.

| Setting | Default | Effect |
| --- | --- | --- |
| `ServiceName` | application name | Service name resource attribute. |
| `UsePrometheusExporter` | `true` | Adds the Prometheus exporter for metrics, and `MapDefaultOpenTelemetry` maps `/metrics`. |
| `UseGrafanaExporter` | `false` | Calls `UseGrafana()` for traces, metrics and logs. Configure it with Grafana's own environment variables. |
| `UseConsoleExporter` | `false` | Console exporter for all three signals. |
| `OpenTelemetryCollectorOptions:Enabled` | `true` | Enables OTLP to a collector. |
| `OpenTelemetryCollectorOptions:OTLPGrpcExporterEndpoint` | `http://localhost:4317` | gRPC endpoint. |
| `OpenTelemetryCollectorOptions:OTLPHttpExporterEndpoint` | `http://localhost:4318` | HTTP/protobuf endpoint. |
| `AspireDashboardOTLPOptions:Enabled` | `true` | Enables OTLP to the dashboard. |
| `AspireDashboardOTLPOptions:OTLPGrpcExporterEndpoint` | `http://localhost:4319` | Dashboard gRPC endpoint. |
| `JaegerOptions:Enabled` | `false` | Traces to Jaeger over OTLP gRPC. |
| `JaegerOptions:OTLPGrpcExporterEndpoint` | `http://localhost:14317` | Jaeger OTLP endpoint. |
| `ZipkinOptions:Enabled` | `false` | Traces to Zipkin. |
| `ZipkinOptions:HttpExporterEndpoint` | `http://localhost:9411/api/v2/spans` | Zipkin endpoint. |
| `ApplicationInsightOTLPOptions:Enabled` and `ConnectionString` | `false` and none | See warning below. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | none | When set (Aspire sets it), a default OTLP exporter is added. |

> [!IMPORTANT]
> The nested defaults above apply only when the section exists. The nested option properties are `null` until the configuration contains a section for them (even an empty one, such as `OpenTelemetryCollectorOptions:Enabled=true`). With no nested sections, only `OTEL_EXPORTER_OTLP_ENDPOINT`, Prometheus, Grafana and console exporters can be active.

```json
{
  "InstrumentationName": "orders-service",
  "OpenTelemetryOptions": {
    "ServiceName": "orders-service",
    "UsePrometheusExporter": true,
    "OpenTelemetryCollectorOptions": {
      "Enabled": true,
      "OTLPHttpExporterEndpoint": ""
    },
    "JaegerOptions": { "Enabled": true }
  }
}
```

```bash
OpenTelemetryOptions__ServiceName=orders-service
OpenTelemetryOptions__OpenTelemetryCollectorOptions__Enabled=true
OpenTelemetryOptions__OpenTelemetryCollectorOptions__OTLPGrpcExporterEndpoint=http://otel-collector:4317
```

## Known gaps

> [!WARNING]
> - **Application Insights is not wired.** `ApplicationInsightOTLPOptions` is read only by a private method that is never called, so the Azure Monitor exporter is never added. Add it yourself through `ConfigureTracing`, or use `OTEL_EXPORTER_OTLP_ENDPOINT` with a collector.
> - **Duplicate exporters.** `OTEL_EXPORTER_OTLP_ENDPOINT` is checked twice, so it registers two default exporters per signal even without nested options. A configured Collector section also enables both its gRPC and HTTP endpoints by default. To use one Collector exporter per signal, leave the environment variable unset, configure the gRPC endpoint, and set `OTLPHttpExporterEndpoint` to an empty string.
> - **`ConfigureTracing` callback runs twice.** The tracer callback is invoked before and after the exporters, so avoid non-idempotent work such as registering processors in it.
> - **`UseOtlpExporter` is not used.** The module always uses per-signal `AddOtlpExporter`.
> - **`HttpExporterEndpoint` for Jaeger is unused.** Only the OTLP gRPC endpoint is read.
> - **Redaction and EF statements.** `SetDbStatementForText` records SQL text in spans. Review it for sensitive data.
> - The reported service version is taken from the calling assembly at registration.

## Usage scenarios

### 1. Local development with the Aspire dashboard

```csharp
// AppHost
builder.AddProject<Projects.Orders>("orders");   // sets OTEL_EXPORTER_OTLP_ENDPOINT
```

```csharp
// Service
builder.AddDefaultOpenTelemetry();
```

Why this configuration: Aspire injects the endpoint variable, so the default exporter reaches the dashboard. Leave the nested sections out to avoid duplicates.

### 2. Docker compose with a collector, Jaeger and Prometheus

```bash
InstrumentationName=orders-service
OpenTelemetryOptions__UsePrometheusExporter=true
OpenTelemetryOptions__OpenTelemetryCollectorOptions__Enabled=true
OpenTelemetryOptions__OpenTelemetryCollectorOptions__OTLPGrpcExporterEndpoint=http://otel-collector:4317
OpenTelemetryOptions__OpenTelemetryCollectorOptions__OTLPHttpExporterEndpoint=
```

Why this configuration: with `OTEL_EXPORTER_OTLP_ENDPOINT` unset, one gRPC exporter per signal sends telemetry to the Collector. The Collector needs its own configured pipelines and backends; it does not automatically fan out to Jaeger, Loki or Tempo. Prometheus can scrape `/metrics` directly. See the [Collector and Loki tutorial](/tutorials/observability) for a runnable local topology.

### 3. Jaeger directly, no collector

```bash
OpenTelemetryOptions__OpenTelemetryCollectorOptions__Enabled=false
OpenTelemetryOptions__JaegerOptions__Enabled=true
OpenTelemetryOptions__JaegerOptions__OTLPGrpcExporterEndpoint=http://jaeger:4317
```

Why this configuration: simple local tracing, with only traces exported.

### 4. Zipkin

```bash
OpenTelemetryOptions__ZipkinOptions__Enabled=true
OpenTelemetryOptions__ZipkinOptions__HttpExporterEndpoint=http://zipkin:9411/api/v2/spans
```

### 5. Prometheus scraping only

```bash
OpenTelemetryOptions__UsePrometheusExporter=true
```

```yaml
scrape_configs:
  - job_name: orders
    metrics_path: /metrics
    static_configs: [{ targets: ["orders:8080"] }]
```

Why this configuration: pull-based metrics without any OTLP endpoint. `MapDefaultOpenTelemetry()` must be called.

### 6. Console exporter to debug telemetry

```bash
OpenTelemetryOptions__UseConsoleExporter=true
```

Why this configuration: shows spans, metrics and logs in the process output.

### 7. Add your own activity source and meter

```csharp
builder.AddDefaultOpenTelemetry(o => o
    .ConfigureTracing(t => t.AddSource("Orders.Billing"))
    .ConfigureMetrics(m => m.AddMeter("Orders.Billing")));
```

Why this configuration: custom sources are only exported once registered.

### 8. Tests

Set `ASPNETCORE_ENVIRONMENT=Test`. Why this configuration: no exporters are registered and `MapDefaultOpenTelemetry` does nothing, so tests make no network calls.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| No telemetry in the dashboard | Environment is `Test`, or no endpoint or nested section configured. |
| Duplicate spans | Both `OTEL_EXPORTER_OTLP_ENDPOINT` and nested OTLP sections are enabled. |
| `/metrics` returns 404 | `MapDefaultOpenTelemetry()` not called, or `UsePrometheusExporter` is false. |
| Squirrel command and query spans missing | `InstrumentationName` differs from the diagnostics registration. |
| Logs missing with Serilog | `writeToProviders` is not enabled. |
| Application Insights receives nothing | Exporter is not wired, see known gaps. |

## Next steps

- [Serilog logging](/guide/modules/serilog-logging)
- [Health checks](/guide/modules/health-check)
- [Aspire integrations](/guide/modules/aspire-integrations)
- [Core diagnostics](/guide/modules/core/diagnostics)
