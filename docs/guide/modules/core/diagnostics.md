---
title: Diagnostics
description: Activities, metrics, trace propagation and telemetry tags in Squirrel.Core (package Squirrel.CoreKit), including command and query handler instrumentation.
---

# Diagnostics

The `Squirrel.Core.Diagnostics` namespaces wrap .NET's `System.Diagnostics` tracing (`ActivitySource`, `Activity`) and metrics (`Meter`) APIs into a small toolkit: a provider that owns the activity source and meter, a runner that executes code inside an activity and sets its status, helpers for trace context propagation across message boundaries, a catalogue of telemetry tag names, and the per-request instrumentation for commands and queries. The contracts (`IDiagnosticsProvider`, `IActivityRunner`, `CreateActivityInfo`) live in `Squirrel.Abstractions.Core.Diagnostics`. Exporting the data to a backend is the job of the [OpenTelemetry](/guide/modules/opentelemetry) module.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions` and `OpenTelemetry.Extensions.Hosting`)
- Namespaces: `Squirrel.Core.Diagnostics`, `Squirrel.Core.Diagnostics.Extensions`, `Squirrel.Core.Commands.Diagnostics`, `Squirrel.Core.Queries.Diagnostics`, `Squirrel.Abstractions.Core.Diagnostics`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: `builder.AddDiagnostics("orders-api")` (extension on `IHostApplicationBuilder`, namespace `Squirrel.Core.Diagnostics.Extensions`)
- Configuration key: `InstrumentationName` (read by the OpenTelemetry module, environment variable `InstrumentationName`)
- Key types: `DiagnosticsProvider`, `ActivityRunner`, `CreateActivityInfo`, `ActivityInfo`, `TelemetryTags`, `DiagnosticsConstant`, `TelemetryPropagator`, `PropagationContextJsonConverter`, `ActivityExtensions`, `TagsExtensions`, `CommandHandlerActivity`, `CommandHandlerMetrics`, `QueryHandlerActivity`, `QueryHandlerMetrics`

> [!NOTE]
> The [Core](/guide/modules/core) page calls the package `Squirrel.Core`. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id used in this page.

## Why a thin layer over System.Diagnostics

.NET already ships the primitives OpenTelemetry uses: an `ActivitySource` creates spans, a `Meter` creates instruments, and listeners decide what is recorded. Without a convention, every team creates its own source names, forgets to set the span status on failure, and builds tag names by hand. Squirrel fixes three things:

1. One `ActivitySource` and one `Meter` per service, named by a single `InstrumentationName`.
2. One way to run code in a span: `IActivityRunner.ExecuteActivityAsync` starts the activity, sets `OK` or `ERROR`, records the exception and logs it.
3. One catalogue of tag and metric names (`TelemetryTags`), prefixed by the same instrumentation name.

```mermaid
flowchart LR
    A["AddDiagnostics(name)"] --> B["IDiagnosticsProvider"]
    A --> C["IActivityRunner"]
    B --> D["ActivitySource"]
    B --> E["Meter"]
    C --> D
    F["OpenTelemetry module"] --> G["AddSource(name)"]
    F --> H["AddMeter(name)"]
    D --> G
    E --> H
    G --> I["Exporter"]
    H --> I
```

The background on traces, spans and metrics is in [Observability](/guide/concepts/observability).

## Registering diagnostics

```csharp
using Squirrel.Core.Diagnostics.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddDiagnostics("orders-api");
```

`AddDiagnostics(this IHostApplicationBuilder builder, string instrumentationName)` does four things:

1. Sets `Activity.DefaultIdFormat` to `ActivityIdFormat.W3C`.
2. Calls `TelemetryTags.Configure(instrumentationName)`, which stores the name used as the prefix of every tag and metric name.
3. Registers `IDiagnosticsProvider` as a singleton, built as `new DiagnosticsProvider(IMeterFactory, instrumentationName)`.
4. Registers `IActivityRunner` as a singleton implemented by `ActivityRunner`.

It needs an `IMeterFactory` from the container. The generic host registers one through the metrics services in current .NET versions; in a plain `ServiceCollection` call `services.AddMetrics()` first.

> [!IMPORTANT]
> `AddCoreServices()` does not call `AddDiagnostics`. It registers `CommandHandlerActivity`, `CommandHandlerMetrics`, `QueryHandlerActivity` and `QueryHandlerMetrics` as transient services (through the command and query bus registration), and those types depend on `IActivityRunner` and `IDiagnosticsProvider`. If you add `DiagnosticsPipelineBehavior<TRequest, TResponse>` to Mediator without calling `AddDiagnostics`, resolving it fails. `DiagnosticsPipelineBehavior` itself is not registered for you either; see [Commands and queries](/guide/modules/core/commands-and-queries).

### Keeping the name consistent

The name appears in two places that you must keep equal:

| Place | Who reads it | Purpose |
| --- | --- | --- |
| Argument of `AddDiagnostics("orders-api")` | `DiagnosticsProvider`, `TelemetryTags` | Names the `ActivitySource` and `Meter`, prefixes tag and metric names. |
| Configuration key `InstrumentationName` | `AddDefaultOpenTelemetry()` in the OpenTelemetry module | Passed to `AddSource(...)` and `AddMeter(...)`, so the exporter collects that source and meter. |

If the two differ, your spans and metrics are created but never exported, because the exporter subscribes to a different source name. When the configuration key is missing, the OpenTelemetry module falls back to `default-instrumentation`, which is also the fallback of `TelemetryTags`.

```json
{
  "InstrumentationName": "orders-api"
}
```

Environment variable form: `InstrumentationName=orders-api`. There is no section prefix because the key sits at the root of the configuration.

`DiagnosticsProvider` validates the name with `NotBeEmptyOrNull()`, so an empty name throws a `ValidationException` (see [Exceptions](/guide/modules/core/exceptions)) when the provider is created. `TelemetryTags.Configure` silently ignores an empty name and keeps the fallback.

## IDiagnosticsProvider and DiagnosticsProvider

| Member | Type | Behavior |
| --- | --- | --- |
| `InstrumentationName` | `string` | The validated name. |
| `ActivitySource` | `ActivitySource` | Created lazily on first access with the instrumentation name and the version of the assembly. |
| `Meter` | `Meter` | Created lazily from `IMeterFactory.Create(name, version)`. |
| `AddCustomActivityListener(ActivityListener)` | `void` | Registers a listener with the source and remembers it for disposal. |
| `AddEmptyListener()` | `void` | Adds a listener that samples everything (`AllDataAndRecorded`), listens to every source, adds a `service.name` tag and writes `Activity Started:` and `Activity Stopped:` lines to the console. |
| `Dispose()` | `void` | Disposes the registered listeners, the source and the meter. |

`AddEmptyListener` exists for tests. `ActivitySource.CreateActivity` returns `null` when nothing listens, so without a listener `ActivityRunner` runs your code with a `null` activity. The empty listener guarantees an activity is created. Do not call it in production code: it writes to the console and samples every activity.

## Running code in an activity

### CreateActivityInfo

`Squirrel.Abstractions.Core.Diagnostics.CreateActivityInfo` describes the span to create.

| Member | Type | Default | Purpose |
| --- | --- | --- | --- |
| `Name` | `string` (required) | none | Span name suffix. The final name is `{InstrumentationName}.{Name}`. |
| `ActivityKind` | `ActivityKind` (required field) | `Internal` | `Internal`, `Client`, `Server`, `Producer` or `Consumer`. Must be set in the object initializer because it is `required`. |
| `Tags` | `IDictionary<string, object?>` | empty | Tags added at creation time. |
| `Parent` | `ActivityContext?` | `null` | Explicit parent context, typically extracted from a message. Takes precedence over `ParentId`. |
| `ParentId` | `string?` | `null` | Parent id string. When both parent fields are empty the runner falls back to `Activity.Current?.ParentId`. |

### IActivityRunner and ActivityRunner

| Method | Returns | Behavior |
| --- | --- | --- |
| `CreateAndStartActivity(CreateActivityInfo)` | `Activity?` | Creates the activity with W3C id format and calls `Start()`. Returns `null` when no listener samples it. You must dispose it. |
| `ExecuteActivityAsync(info, Func<Activity?, CancellationToken, Task> action, ct)` | `Task` | Runs `action` inside the activity. |
| `ExecuteActivityAsync<TResult>(info, Func<Activity?, CancellationToken, Task<TResult>> action, ct)` | `Task<TResult?>` | Same, returning the result. |

Both `ExecuteActivityAsync` overloads share one lifecycle:

```mermaid
sequenceDiagram
    participant C as Caller
    participant R as ActivityRunner
    participant A as Activity
    C->>R: ExecuteActivityAsync(info, action)
    R->>A: create and start
    R->>C: invoke action(activity, ct)
    alt action succeeds
        R->>A: SetOkStatus()
    else action throws
        R->>A: SetErrorStatus(exception)
        R->>R: log error with ILogger
        R-->>C: rethrow
    end
    R->>A: dispose
```

The runner always rethrows, so it never swallows failures. The exception is logged at error level through `ILogger<ActivityRunner>`, and the activity gets the `otel.status_code` tag set to `ERROR` plus exception details.

## Activity helpers

`Squirrel.Core.Diagnostics.Extensions.ActivityExtensions` provides these extension methods on `Activity`. Each throws `ArgumentNullException` for a null activity (except `SetExceptionTags`).

| Method | Returns | Behavior |
| --- | --- | --- |
| `SetOkStatus(description = null)` | `Activity` | `SetStatus(Ok)`, tag `otel.status_code` = `OK`, and `otel.status_description` when a description is given. |
| `SetUnsetStatus(description = null)` | `Activity` | Same with `Unset` and `UNSET`. |
| `SetErrorStatus(Exception? exception, description = null)` | `Activity` | Tag `otel.status_code` = `ERROR`, optional `otel.status_description`, then `SetExceptionTags`. The description is stored as a tag only; it is not passed to `SetStatus`. |
| `SetExceptionTags(Exception? ex)` | `Activity` | For a non-null exception: `SetStatus(Error)`, `AddException(ex)`, and tags `exception.message`, `exception.stacktrace` (the full `ToString()`), `exception.type` (full type name). |
| `GetParentTags()` | `Dictionary<string, object?>` | Tags of the parent activity, or the tags of the first link when there is no parent. |
| `ExtractImportantInformation()` | `ActivityInfo` | Snapshot of the activity; see below. |

`TagsExtensions` adds `AddMetadataAsTags(this IDictionary<string, object> metadata, Activity activity)`, which calls `SetTag` for every entry, and `MergeTags(params IEnumerable<KeyValuePair<string, string?>>[])`, which merges collections with later collections overriding earlier keys.

### ActivityInfo

`ExtractImportantInformation()` copies the interesting parts of an activity into a plain object that is easy to log, serialize or assert on.

| Property | Source |
| --- | --- |
| `Name` | `Activity.DisplayName` |
| `StartTime` | `StartTimeUtc` |
| `Duration` | `Duration` |
| `Status` | Value of the `otel.status_code` tag, or `Unknown` when absent |
| `StatusDescription` | Value of `otel.status_description`, if any |
| `Tags` | All tags as `IDictionary<string, string?>` |
| `Events` | `IList<ActivityEventInfo>` with `Name`, `Timestamp`, `Attributes` per event |
| `TraceId`, `SpanId` | String forms of the ids |

`ParentId`, `Parent` and `Kind` exist on `ActivityInfo` but `ExtractImportantInformation` does not fill them. The method is safe to call on a finished activity.

## Telemetry tags

`Squirrel.Core.Diagnostics.TelemetryTags` is a static catalogue of OpenTelemetry semantic-convention keys plus service-specific keys.

### Constants

These are `const string` values that never change.

| Group | Keys (examples) |
| --- | --- |
| `Tracing.Service` | `peer.service`, `service.name`, `service.instance.id`, `service.version`, `service.namespace` |
| `Tracing.Messaging` | `messaging.system`, `messaging.operation.type`, `messaging.message_id`, `messaging.conversation_id`, `messaging.correlation_id`, `messaging.causation_id`, `messaging.destination.name`, `messaging.consumer.group.name`, `messaging.destination.partition.id`; nested `OperationType` (`receive`, `send`, `process`), `System` (`rabbitmq`, `kafka`, `servicebus`, `eventhubs`, `eventgrid`, `aws_sqs`, `gcp_pubsub`, `activemq`, `pulsar`), `RabbitMQ` and `Kafka` |
| `Tracing.Db` | `db.system`, `db.name`, `db.statement`, `db.operation`, `db.user`, `db.connection_string`, `db.mongodb.collection`, `db.redis.database_index` and others |
| `Tracing.Exception` | `exception` (event name), `exception.type`, `exception.message`, `exception.stacktrace` |
| `Tracing.Otel` | `otel.status_code`, `otel.status_description` |
| `Tracing.Message`, `Tracing.Event` | `message.type`, `message.id`, `event.name`, `event.type` |

`Tracing.Messaging.RabbitMQ` and `Tracing.Messaging.Kafka` each provide `ProducerTags(...)` and `ConsumerTags(...)` helpers that return a dictionary of tags for a producer or consumer span.

> [!WARNING]
> `RabbitMQ.ProducerTags` and `RabbitMQ.ConsumerTags` set `messaging.system` to `System.Kafka` (`kafka`), not `rabbitmq`. If you use them for RabbitMQ spans, overwrite the `messaging.system` entry yourself.

### Service-prefixed names

`Tracing.Application.Commands`, `Queries` and `Events`, and `Metrics.Application.Commands`, `Queries` and `Events` are `static string` fields (not constants) built from the instrumentation name: for example `orders-api.command`, `orders-api.command.type`, `orders-api.command.handler`, `orders-api.command.handler.type`, `orders-api.query.handler.type`, `orders-api.event.handler`.

Metric names add suffixes to the handler name: `.success.count`, `.failed.count`, `.active.count`, `.total.count` and `.duration`.

> [!WARNING]
> These fields are initialized the first time a nested class is accessed. `TelemetryTags.Configure` must run before that moment, which `AddDiagnostics` guarantees when it runs at startup. Calling `Configure` later leaves the names built from `default-instrumentation`. The misspelled member name `FaildCount` is the real identifier in the source.

### DiagnosticsConstant

`Squirrel.Core.Diagnostics.DiagnosticsConstant` holds `InstrumentationName` (`"InstrumentationName"`, the configuration key) and `Components`, a set of string prefixes used for span names: `CommandHandler`, `QueryHandler`, `EventStore`, `Producer`, `Consumer`, `EventHandler`. Use them to name your own spans consistently, for example `$"{DiagnosticsConstant.Components.Consumer}.OrdersConsumer/Handle"`.

## Trace propagation across messages

A trace only continues across a message broker, an outbox or an event stream if the trace context travels with the message. `TelemetryPropagator` is a static wrapper over OpenTelemetry's `TextMapPropagator`.

| Method | Purpose |
| --- | --- |
| `UseDefaultCompositeTextMapPropagator()` | Replaces the propagator with a composite of `TraceContextPropagator` (W3C `traceparent` and `tracestate`) and `BaggagePropagator`. |
| `Inject<T>(this PropagationContext, T carrier, Action<T,string,string> setter)` | Writes the context into a carrier such as a header dictionary. |
| `Extract<T>(T carrier, Func<T,string,IEnumerable<string>> getter)` | Reads a `PropagationContext` from a carrier. An overload takes an existing context. |
| `Propagate<T>(this Activity? activity, T carrier, setter)` | Builds a `PropagationContext` from the activity and the current baggage, injects it, and returns it. Returns `null` when the activity is `null`. |
| `GetPropagationContext(Activity? activity = null)` | Context of the given or current activity with the current baggage, or `null` when there is no activity. |

The producer calls `Propagate`, the consumer calls `Extract` and passes `propagationContext.ActivityContext` as `CreateActivityInfo.Parent`. `MartenEventsConsumer` in `Squirrel.Persistence.Marten` follows exactly this pattern for event headers.

### PropagationContextJsonConverter

`PropagationContextJsonConverter` is a `System.Text.Json` `JsonConverter<PropagationContext>`, for message envelopes that store the context as JSON.

- `Write` emits a JSON object with whatever keys the active propagator injects, normally `traceparent`, `tracestate` and `baggage`.
- `Read` expects a JSON object and recovers only `traceparent` and `tracestate`; baggage is not restored. It throws `JsonException("Expected a JSON object.")` for any other token type.

Squirrel does not register the converter for you. Add it to the `JsonSerializerOptions` that serialize your envelopes.

## Command and query instrumentation

`CommandHandlerActivity`, `CommandHandlerMetrics`, `QueryHandlerActivity` and `QueryHandlerMetrics` are the building blocks of `DiagnosticsPipelineBehavior<TRequest, TResponse>`. The behavior, the metric table and the known defects of the current implementation are documented in [Commands and queries](/guide/modules/core/commands-and-queries#diagnosticspipelinebehavior). The parts that concern diagnostics:

| Type | Registered as | Role |
| --- | --- | --- |
| `CommandHandlerActivity` | Transient | `Execute<TCommand>(action, ct)` and `Execute<TCommand, TResult>(action, ct)` run the handler through `IActivityRunner`. Activity name `CommandHandler.{HandlerName}/{CommandName}`, kind `Consumer`, four command tags. |
| `QueryHandlerActivity` | Transient | `Execute<TQuery, TResult>(action, ct)`. Activity name `QueryHandler.{HandlerName}/{QueryName}`, kind `Consumer`, four query tags. |
| `CommandHandlerMetrics` | Transient | `StartExecuting<TCommand>()`, `FinishExecuting<TCommand>()`, `FailedCommand<TCommand>()`. |
| `QueryHandlerMetrics` | Transient | `StartExecuting<TQuery>()`, `FinishExecuting<TQuery>()`, `FailedQuery<TQuery>()`. |

Instruments are created in the constructor from `IDiagnosticsProvider.Meter`: an `UpDownCounter<long>` (active), three `Counter<long>` (total, success, failed) and a `Histogram<double>` with unit `s` (duration).

> [!WARNING]
> Four behaviors of the current code matter in production:
>
> - `QueryHandlerMetrics` uses the `Metrics.Application.Commands` names. Query and command measurements share the same instruments and are told apart by tags only.
> - Failures increment the failed counter but never decrement the active counter.
> - Duration records `Stopwatch.Elapsed.Seconds`, the whole-seconds component, so sub-second handlers record `0`.
> - The handler type is found by calling `Assembly.GetTypes()` on the request's assembly on every start, finish and failure. This reflection scan runs per request and costs more the larger the assembly is.

## Testing

Create a provider by hand with an `IMeterFactory`, add the empty listener, and assert on the recorded activity.

```csharp
using System.Diagnostics;
using System.Diagnostics.Metrics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Squirrel.Abstractions.Core.Diagnostics;
using Squirrel.Core.Diagnostics;
using Squirrel.Core.Diagnostics.Extensions;

public class ActivityRunnerTests
{
    [Fact]
    public async Task Should_SetErrorStatus_When_ActionThrows()
    {
        var meterFactory = new ServiceCollection()
            .AddMetrics()
            .BuildServiceProvider()
            .GetRequiredService<IMeterFactory>();
        using var provider = new DiagnosticsProvider(meterFactory, "tests");
        provider.AddEmptyListener();
        var runner = new ActivityRunner(provider, NullLogger<ActivityRunner>.Instance);
        Activity? captured = null;

        var act = () =>
            runner.ExecuteActivityAsync(
                new CreateActivityInfo { Name = "fail", ActivityKind = ActivityKind.Internal },
                (activity, _) =>
                {
                    captured = activity;
                    throw new InvalidOperationException("boom");
                }
            );

        await Should.ThrowAsync<InvalidOperationException>(act);
        captured!.ExtractImportantInformation().Status.ShouldBe("ERROR");
    }
}
```

## Usage scenarios

### Minimal service with exported traces and metrics

Use this for a new API that should show up in an OTLP backend with sensible names.

```csharp
using Squirrel.Core.Diagnostics.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddDiagnostics(builder.Configuration["InstrumentationName"] ?? "orders-api");
builder.AddDefaultOpenTelemetry();
```

```json
{
  "InstrumentationName": "orders-api"
}
```

Equivalent environment variable: `InstrumentationName=orders-api`.

Why this configuration: reading the name from configuration once and passing it to both calls keeps the `ActivitySource`, the `Meter`, the tag prefix and the exporter subscription in sync. Without `AddDefaultOpenTelemetry()` the data is produced but nothing exports it.

### A custom span around a business operation

Use this when a handler calls an external system and you want its own span with tags and the right kind.

```csharp
using System.Diagnostics;
using Squirrel.Abstractions.Core.Diagnostics;
using Squirrel.Core.Diagnostics;

namespace Orders.Payments;

public class PaymentGateway(IActivityRunner runner, HttpClient http)
{
    public Task<PaymentResult?> ChargeAsync(Guid orderId, decimal amount, CancellationToken ct) =>
        runner.ExecuteActivityAsync<PaymentResult>(
            new CreateActivityInfo
            {
                Name = "PaymentGateway/Charge",
                ActivityKind = ActivityKind.Client,
                Tags = new Dictionary<string, object?>
                {
                    ["order.id"] = orderId,
                    [TelemetryTags.Tracing.Service.PeerService] = "payments",
                },
            },
            async (activity, token) =>
            {
                var response = await http.PostAsJsonAsync("/charges", new { orderId, amount }, token);
                activity?.SetTag("payment.status", (int)response.StatusCode);
                response.EnsureSuccessStatusCode();

                return (await response.Content.ReadFromJsonAsync<PaymentResult>(token))!;
            },
            ct
        );
}
```

Why this configuration: kind `Client` and the `peer.service` tag let a backend draw the dependency. The activity argument is nullable because no listener may be attached, so use `activity?.` for every call. Any exception is recorded and rethrown by the runner.

### Continuing a trace across a message

Use this when a producer writes a message and a consumer, possibly in another service, handles it later.

```csharp
using System.Diagnostics;
using Squirrel.Abstractions.Core.Diagnostics;
using Squirrel.Core.Diagnostics;
using Squirrel.Core.Diagnostics.Extensions;

namespace Orders.Messaging;

public static class TraceHeaders
{
    public static Dictionary<string, string> Capture()
    {
        var headers = new Dictionary<string, string>();
        Activity.Current.Propagate(headers, (h, key, value) => h[key] = value);

        return headers;
    }
}

public class OrderCreatedConsumer(IActivityRunner runner)
{
    public Task ConsumeAsync(Dictionary<string, string> headers, CancellationToken ct)
    {
        var context = TelemetryPropagator.Extract(
            headers,
            (h, key) => h.TryGetValue(key, out var value) ? new[] { value } : Array.Empty<string>()
        );

        return runner.ExecuteActivityAsync(
            new CreateActivityInfo
            {
                Name = $"{DiagnosticsConstant.Components.Consumer}.OrderCreatedConsumer/Handle",
                ActivityKind = ActivityKind.Consumer,
                Parent = context.ActivityContext,
            },
            (_, token) => Task.CompletedTask,
            ct
        );
    }
}
```

Why this configuration: `Propagate` stores `traceparent` and `tracestate` in the message headers, and the consumer restores the parent through `CreateActivityInfo.Parent`. The two spans then appear in one trace. If the headers are serialized to JSON as a `PropagationContext`, register `PropagationContextJsonConverter` in your `JsonSerializerOptions`; note it drops baggage when reading.

### Local debugging without a backend

Use this on a developer machine to see activities in the console.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddDiagnostics("orders-api");

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.Services.GetRequiredService<IDiagnosticsProvider>().AddEmptyListener();
}

app.Run();
```

Why this configuration: the empty listener samples everything and prints `Activity Started:` and `Activity Stopped:` lines, so you see spans without an exporter. It samples every activity, so keep it out of production.

### Capturing finished activities in an integration test

Use this when a test must verify which spans a request produced.

```csharp
using System.Diagnostics;
using Squirrel.Abstractions.Core.Diagnostics;
using Squirrel.Core.Diagnostics.Extensions;

var recorded = new List<ActivityInfo>();
var listener = new ActivityListener
{
    ShouldListenTo = source => source.Name == "tests",
    Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
    ActivityStopped = activity => recorded.Add(activity.ExtractImportantInformation()),
};

provider.AddCustomActivityListener(listener);

// run the code under test, then:
recorded.ShouldContain(info => info.Status == "OK");
```

Why this configuration: `AddCustomActivityListener` keeps a reference so `DiagnosticsProvider.Dispose()` removes the listener at the end of the test. `ActivityInfo` is easier to assert on than a live `Activity`.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| No spans reach the backend | The exporter subscribes to a different source name. Make `AddDiagnostics(name)` and the `InstrumentationName` configuration value identical. |
| Activity is `null` inside the action | No `ActivityListener` samples the source. Enable the OpenTelemetry module or call `AddEmptyListener()` in tests. |
| Resolving `CommandHandlerActivity` fails | `IActivityRunner` is not registered. Call `AddDiagnostics(...)` before building the host. |
| Metric names start with `default-instrumentation` | `TelemetryTags.Configure` ran after the tag classes were first used, or the name was empty. Call `AddDiagnostics` first thing in startup. |
| Consumer spans start a new trace | The parent was not passed. Extract the context and set `CreateActivityInfo.Parent`. |
| Baggage is missing after deserialization | `PropagationContextJsonConverter.Read` restores only `traceparent` and `tracestate`. |

## Next steps

- [Commands and queries](/guide/modules/core/commands-and-queries): the pipeline behavior that uses these types.
- [OpenTelemetry](/guide/modules/opentelemetry): exporters, sources and meters.
- [Observability](/guide/concepts/observability): traces, metrics and logs in a Squirrel service.
- [Messaging](/guide/modules/core/messaging): the outbox and envelopes that carry trace context.
