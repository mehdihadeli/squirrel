---
title: Serilog logging
description: Structured logging for Squirrel services with Serilog sinks for console, file, Seq, Elasticsearch and Grafana Loki, OpenTelemetry forwarding, request log enrichment and known gaps.
---

# Serilog logging

`Squirrel.SerilogLogging` replaces the default .NET logging providers with Serilog. Sinks are chosen from options, framework log levels and overrides come from configuration, and logs can still flow to OpenTelemetry.

## At a glance

- **Package:** `Squirrel.SerilogLogging`
- **Namespaces:** `Squirrel.SerilogLogging`, `Squirrel.SerilogLogging.Extensions`, `Squirrel.SerilogLogging.Enrichers`
- **Install:** `dotnet add package Squirrel.SerilogLogging`
- **Registration:** `builder.AddCustomSerilog(extraConfigure, configurator)`
- **Options:** `SerilogOptions` (section `SerilogOptions`)
- **Key types:** `LogEnricher`, `BaggageEnricher`, `WithBaggage()`
- **Related:** [OpenTelemetry](/guide/modules/opentelemetry), [Core diagnostics](/guide/modules/core/diagnostics)

## Registration

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCustomSerilog(
    extraConfigure: logger => logger.Enrich.WithBaggage(),
    configurator: options => options.SeqUrl = "http://localhost:5341");

var app = builder.Build();
app.Run();
```

| Argument | Purpose |
| --- | --- |
| `extraConfigure` | `Action<LoggerConfiguration>` run after configuration is read, to add sinks or enrichers. |
| `configurator` | `Action<SerilogOptions>` run after binding, to override option values. |

What it does:

1. Binds `SerilogOptions` and applies `configurator`.
2. Clears the other logging providers, so framework logs are not written twice.
3. Registers Serilog with `ReadFrom.Configuration` using the section name `SerilogOptions`, so `MinimumLevel`, overrides and extra sinks can be defined in configuration.
4. Adds enrichers: `Application` property, `FromLogContext`, and exception details.
5. Adds sinks selected by the options.
6. Writes to the remaining providers (for OpenTelemetry) when `ExportLogsToOpenTelemetry` is `true`.

```mermaid
flowchart LR
    APP[ILogger] --> S[Serilog]
    S --> C[Console - Spectre, async]
    S --> F[File - rolling daily]
    S --> Q[Seq]
    S --> E[Elasticsearch data stream]
    S --> L[Grafana Loki]
    S -->|writeToProviders| O[OpenTelemetry logging provider]
```

## Options

| Setting | Env variable | Default | Effect |
| --- | --- | --- | --- |
| `SerilogOptions:UseConsole` | `SerilogOptions__UseConsole` | `true` | Async Spectre console sink with `LogTemplate`. |
| `SerilogOptions:LogTemplate` | `SerilogOptions__LogTemplate` | `{Timestamp:yyyy-MM-dd HH:mm:ss.fff} {Level} - {Message:lj}{NewLine}{Exception}` | Output template for console and file sinks. |
| `SerilogOptions:LogPath` | `SerilogOptions__LogPath` | none | Async file sink, daily rolling and size roll-over. |
| `SerilogOptions:SeqUrl` | `SerilogOptions__SeqUrl` | none | Seq sink. |
| `SerilogOptions:ElasticSearchUrl` | `SerilogOptions__ElasticSearchUrl` | none | Elasticsearch data stream sink named `{application}-{environment}-{yyyy-MM}`. |
| `SerilogOptions:GrafanaLokiUrl` | `SerilogOptions__GrafanaLokiUrl` | none | Grafana Loki sink. |
| `SerilogOptions:ExportLogsToOpenTelemetry` | `SerilogOptions__ExportLogsToOpenTelemetry` | `true` | Passes events on to other registered logger providers, such as OpenTelemetry. |
| `SerilogOptions:Enabled` | `SerilogOptions__Enabled` | `false` | Declared but not read. Serilog is active whenever `AddCustomSerilog` is called. |

Minimum levels and overrides use the standard Serilog configuration layout under the same section:

```json
{
  "SerilogOptions": {
    "UseConsole": true,
    "SeqUrl": "http://localhost:5341",
    "LogPath": "logs/orders-.log",
    "MinimumLevel": {
      "Default": "Information",
      "Override": {
        "Microsoft.AspNetCore": "Warning",
        "System": "Warning"
      }
    }
  }
}
```

> [!WARNING]
> - **Grafana Loki labels are hard-coded.** The sink always adds the label `service=vertical-slice-template`, and promotes only the property `app`. Override by adding your own Loki sink in `extraConfigure`, or accept the label.
> - **`Enabled` has no effect.**
> - **`UseSerilogRequestLogging` is not called.** The package provides `LogEnricher` for it, but you must add the middleware yourself (see below).
> - A console sink named in configuration and `UseConsole` produce duplicated lines. Use one.
> - The Elasticsearch data stream name uses `DateTime.Now`, evaluated at registration, so the month is fixed for the life of the process.

## Request logging

`LogEnricher` provides ready-made pieces for Serilog's request logging middleware:

```csharp
app.UseSerilogRequestLogging(options =>
{
    options.EnrichDiagnosticContext = LogEnricher.EnrichFromRequest;
    options.GetLevel = LogEnricher.GetLogLevel;
});
```

| Piece | Behavior |
| --- | --- |
| `EnrichFromRequest` | Adds `Host`, `Protocol`, `Scheme`, `QueryString` (when present), `ContentType`, `UserId` (name identifier claim) and `EndpointName`. |
| `GetLevel` | `Error` for exceptions and 5xx, `Debug` for paths containing `health` or `swagger`, otherwise `Information`. |

> [!CAUTION]
> `QueryString` is logged as is. Do not put secrets in query strings, or remove that property.

## Baggage enricher

`WithBaggage()` copies the current `Activity` baggage entries into each log event, if the property is not already present. It correlates logs with distributed trace context.

```csharp
builder.AddCustomSerilog(extraConfigure: logger => logger.Enrich.WithBaggage());
```

## Usage scenarios

### 1. Console only for local development

```bash
SerilogOptions__UseConsole=true
```

Why this configuration: the default. A readable Spectre console output.

### 2. Seq for local log search

```bash
SerilogOptions__SeqUrl=http://localhost:5341
```

Why this configuration: structured search with one container.

### 3. Rolling file logs in a VM or container volume

```bash
SerilogOptions__UseConsole=false
SerilogOptions__LogPath=/var/log/orders/orders-.log
```

Why this configuration: daily rolling files, written asynchronously.

### 4. Elasticsearch and Kibana

```bash
SerilogOptions__ElasticSearchUrl=http://elasticsearch:9200
```

Why this configuration: events go to a data stream per application, environment and month. See [Aspire integrations](/guide/modules/aspire-integrations) for the Elasticsearch and Kibana helpers.

### 5. Logs to OpenTelemetry and Serilog sinks together

```csharp
builder.AddCustomSerilog();
builder.AddDefaultOpenTelemetry();
```

```bash
SerilogOptions__ExportLogsToOpenTelemetry=true
```

Why this configuration: the OpenTelemetry logger provider only receives events when Serilog writes to providers. Set it to `false` if only Serilog sinks should receive logs.

### 6. Quiet framework noise, keep your own logs verbose

```json
{
  "SerilogOptions": {
    "MinimumLevel": {
      "Default": "Debug",
      "Override": { "Microsoft": "Warning", "System": "Warning", "Orders": "Debug" }
    }
  }
}
```

### 7. Add a custom sink in code

```csharp
builder.AddCustomSerilog(extraConfigure: logger =>
    logger.WriteTo.Async(w => w.Http("https://logs.example.com/ingest", queueLimitBytes: null)));
```

Why this configuration: any Serilog sink can be added next to the built-in ones.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Logs appear twice | A sink is both in configuration and enabled by options, or another provider is added after `AddCustomSerilog`. |
| No logs in OpenTelemetry | `ExportLogsToOpenTelemetry` is `false`, or OpenTelemetry is not registered. |
| Minimum level ignored | The `MinimumLevel` section is not under `SerilogOptions`. |
| No request lines | `UseSerilogRequestLogging` not called, or the level is above `Information`. |
| Loki shows label `vertical-slice-template` | Hard-coded label, see warning. |

## Next steps

- [OpenTelemetry](/guide/modules/opentelemetry)
- [Core diagnostics](/guide/modules/core/diagnostics)
- [Aspire integrations](/guide/modules/aspire-integrations)
