# Squirrel.OpenTelemetry

OpenTelemetry tracing, metrics, and logs with Prometheus, OTLP, and optional exporters.

## Install

```bash
dotnet add package Squirrel.OpenTelemetry
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddDefaultOpenTelemetry(options => options.ServiceName = "orders-api");

var app = builder.Build();
app.MapDefaultOpenTelemetry();
```

| Method | Parameter | Purpose |
| --- | --- | --- |
| `AddDefaultOpenTelemetry` | `configure` (optional) | Overrides `OpenTelemetryOptions` after binding. |
| `MapDefaultOpenTelemetry` | none | Maps the `/metrics` endpoint when Prometheus is enabled. |

The registration does not add exporters in test environments.

## Configuration

`OpenTelemetryOptions` is bound from the `OpenTelemetryOptions` section. Environment variables use `__`, for example `OpenTelemetryOptions__UsePrometheusExporter`.

| Property | Default | Purpose |
| --- | --- | --- |
| `ServiceName` | none | Service name reported in traces, metrics, and logs. |
| `UsePrometheusExporter` | `true` | Exposes metrics on `/metrics`. |
| `UseGrafanaExporter` | `false` | Enables the Grafana exporter. |
| `UseConsoleExporter` | `false` | Writes telemetry to the console. |
| `Zipkin:Enabled` | `false` | Exports traces to Zipkin at `http://localhost:9411/api/v2/spans`. |
| `Jaeger:Enabled` | `false` | Exports traces to Jaeger through OTLP gRPC at `http://localhost:14317`. |
| `OpenTelemetryCollector:Enabled` | `true` | Sends telemetry to an OpenTelemetry Collector (gRPC `4317`, HTTP `4318`). |
| `AspireDashboardOTLP:Enabled` | `true` | Sends telemetry to the Aspire dashboard (gRPC `4319`). |
| `ApplicationInsightOTLP:Enabled` | `false` | Sends telemetry to Azure Application Insights through OTLP. |

```json
{
  "OpenTelemetryOptions": {
    "ServiceName": "orders-api",
    "Zipkin": { "Enabled": true }
  }
}
```
