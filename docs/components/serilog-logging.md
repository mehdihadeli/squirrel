# Squirrel.SerilogLogging

Serilog logging with console, Seq, Elasticsearch, Grafana Loki, OpenTelemetry, and file sinks.

## Install

```bash
dotnet add package Squirrel.SerilogLogging
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCustomSerilog(
    extraConfigure: logger => logger.Enrich.WithProperty("Team", "orders"),
    configurator: options => options.UseConsole = true);
```

| Parameter | Default | Purpose |
| --- | --- | --- |
| `extraConfigure` | `null` | Extra `LoggerConfiguration` steps, applied after the defaults. |
| `configurator` | `null` | Overrides `SerilogOptions` after binding. |

The configurator runs twice during startup. Keep it free of side effects.

## Configuration

`SerilogOptions` is bound from the `SerilogOptions` section. Environment variables use `__`, for example `SerilogOptions__SeqUrl`.

| Property | Default | Purpose |
| --- | --- | --- |
| `SeqUrl` | `null` | Seq server URL. |
| `UseConsole` | `true` | Writes logs to the console. |
| `ExportLogsToOpenTelemetry` | `true` | Exports logs through OpenTelemetry. |
| `ElasticSearchUrl` | `null` | Elasticsearch sink URL. |
| `GrafanaLokiUrl` | `null` | Grafana Loki sink URL. The `service` label is fixed to `vertical-slice-template`. |
| `LogPath` | `null` | File sink path. |
| `LogTemplate` | package default | Console and file output template. |
| `Enabled` | `false` | Defined but not read by the package. |

`WithBaggage` copies distributed tracing baggage into log properties.

```json
{
  "SerilogOptions": {
    "SeqUrl": "http://localhost:5341",
    "LogPath": "logs/orders-.txt"
  }
}
```
