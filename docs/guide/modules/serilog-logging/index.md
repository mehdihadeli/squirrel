# Serilog logging

`Squirrel.SerilogLogging` replaces the default .NET logging providers with Serilog. It binds `SerilogOptions` from configuration.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddCustomSerilog(extraConfigure, configurator)` | `IHostApplicationBuilder` | Configures Serilog as the logging provider. Both parameters are optional. |

`extraConfigure` receives a `LoggerConfiguration` for adding sinks. `configurator` receives `SerilogOptions`.

## Install

```bash
dotnet add package Squirrel.SerilogLogging
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCustomSerilog(
    extraConfigure: logger => logger.WriteTo.Console()
);

var app = builder.Build();
app.Run();
```

## Configuration

| Property | Default | Notes |
| --- | --- | --- |
| `Enabled` | `false` | Turns the Serilog pipeline on. |
| `UseConsole` | `true` | Writes logs to the console. |
| `ExportLogsToOpenTelemetry` | `true` | Forwards logs to OpenTelemetry. |
| `LogTemplate` | set by the module | Output template for log lines. |

The module clears the default .NET logging providers, so logs are not written twice.

## Next steps

- [OpenTelemetry](/guide/modules/opentelemetry) receives logs when `ExportLogsToOpenTelemetry` is enabled.
