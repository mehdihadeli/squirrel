# OpenTelemetry

`Squirrel.OpenTelemetry` configures tracing, metrics, and exporters. It sets the W3C activity ID format and binds its options from configuration.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddDefaultOpenTelemetry(configureOptions)` | `IHostApplicationBuilder` | Registers OpenTelemetry with the configured exporters. |
| `MapDefaultOpenTelemetry()` | `WebApplication` | Maps the Prometheus scraping endpoint (`/metrics`) when `UsePrometheusExporter` is `true`. |

## Install

```bash
dotnet add package Squirrel.OpenTelemetry
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddDefaultOpenTelemetry();

var app = builder.Build();

app.MapDefaultOpenTelemetry();

app.Run();
```

## Configuration

`OpenTelemetryOptions` is bound from configuration.

| Property | Default | Notes |
| --- | --- | --- |
| `ServiceName` | none | Service name reported to exporters. |
| `UsePrometheusExporter` | `true` | Exposes Prometheus metrics. |
| `UseGrafanaExporter` | `false` | Enables Grafana export. |
| `UseConsoleExporter` | `false` | Writes telemetry to the console. |
| `ZipkinOptions` | none | Zipkin exporter. Has `Enabled` and `HttpExporterEndpoint`. |
| `JaegerOptions` | none | Jaeger exporter. Has `Enabled`. |
| `OpenTelemetryCollectorOptions` | none | OTLP collector. Has `Enabled`, default `true`. |
| `AspireDashboardOTLPOptions` | none | Aspire dashboard OTLP. Has `Enabled`, default `true`. |
| `ApplicationInsightOTLPOptions` | none | Application Insights OTLP. Has `Enabled`. |

The instrumentation name is read from the `DiagnosticsConstant.InstrumentationName` configuration key and falls back to `default-instrumentation`.

## Next steps

- [Serilog logging](/guide/modules/serilog-logging) for log output that can be exported through OpenTelemetry.
- [Health Check](/guide/modules/health-check) for the checks these endpoints report.
- [Aspire integrations](/guide/modules/aspire-integrations) for local collectors and dashboards.
