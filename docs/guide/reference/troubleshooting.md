---
title: Troubleshooting
description: Cross-module index of common Squirrel problems with symptoms, causes and fixes, covering startup, registration order, configuration, persistence, messaging, telemetry and known documented gaps.
---

# Troubleshooting

Each module page has its own troubleshooting table. This page collects the problems that cross modules, and the documented gaps worth knowing before they surprise you.

## Startup and registration

| Symptom | Cause | Fix |
| --- | --- | --- |
| `NotImplementedException` from a mediator call | The placeholder mediator from `AddCoreServices()` is in use. | Call `AddMediator` before `AddCoreServices()`. |
| No request logs or metrics | Pipeline behaviors not listed in `PipelineBehaviors`. | Add `DiagnosticsPipelineBehavior<,>` and `LoggingBehavior<,>`. |
| Ambiguous `ICommand` or `IQuery` | Both `Mediator` and `Squirrel.Abstractions.*` namespaces are imported. | Import only the Squirrel namespaces. |
| Package not found for `Squirrel.Core` | The NuGet id is `Squirrel.CoreKit`. | Install `Squirrel.CoreKit`. |
| `Unable to resolve service` at start | A module's registration is missing, for example a checkpoint repository. | Read the module's **Registration** section. |

## Configuration

| Symptom | Cause | Fix |
| --- | --- | --- |
| Setting ignored | Section name differs from the options class name. | Use `<OptionsClass>` as the section, see [Configuration](/guide/configuration). |
| Nested feature disabled | Nested option is `null` until its section exists. | Add the section, even if only one key. |
| Env var ignored | Used `:` instead of `__`. | Use double underscores. |

## Web and health

| Symptom | Cause | Fix |
| --- | --- | --- |
| `/health` 404 | `MapDefaultHealthChecks()` not called. | Call it after `Build()`. |
| Health cache or timeout not applied | Output cache and request timeout middleware are not added. | Add `UseOutputCache()` and `UseRequestTimeouts()`, see [Health checks](/guide/modules/health-check). |
| Errors return HTML | Exception handler middleware not enabled. | `app.UseExceptionHandler()` and `AddCustomProblemDetails`. |

## Persistence

| Symptom | Cause | Fix |
| --- | --- | --- |
| Interceptors not applied (EF Core PostgreSQL) | Documented gap in registration. | See [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres). |
| Mongo settings ignored | Documented gap in client creation. | See [MongoDB](/guide/modules/persistence-mongo). |
| Marten stream identity string unsupported | Documented limit. | See [Marten](/guide/modules/persistence-marten). |
| Wrong expected version (EventStoreDB) | Append overload without an expected version on an existing stream. | Use the overload with `ExpectedStreamVersion`. |
| `NullReferenceException` in the EventStoreDB subscription | `SubscriptionOptions` section missing. | Set `EventStoreDbOptions:SubscriptionOptions:SubscriptionId`. |

## Messaging

| Symptom | Cause | Fix |
| --- | --- | --- |
| Duplicate handling | At-least-once delivery. | Make handlers idempotent. |
| Events not delivered | Outbox processor not running or transaction not committed. | See [Events and messaging](/guide/concepts/events-and-messaging). |
| Serialization data loss | MemoryPack serializers in Squirrel are lossy for some types. | See [Serialization](/guide/modules/serialization). |

## Telemetry

| Symptom | Cause | Fix |
| --- | --- | --- |
| No telemetry | Environment is `Test`, or no exporter configured. | See [OpenTelemetry](/guide/modules/opentelemetry). |
| Duplicate spans | Several OTLP exporters registered. | Use one endpoint source. |
| Logs missing in OpenTelemetry | `ExportLogsToOpenTelemetry` false. | Enable it. |
| Application Insights silent | Exporter not wired. | See the known gaps in the OpenTelemetry page. |
| Loki label `vertical-slice-template` | Hard-coded label. | Add your own Loki sink. |

## Email

| Symptom | Cause | Fix |
| --- | --- | --- |
| No error but no email | SMTP errors are swallowed and logged. | Check logs. |
| Code overrides ignored | `configureOptions` registers a named option. | Use configuration. |

## Local infrastructure (Aspire)

| Symptom | Cause | Fix |
| --- | --- | --- |
| `AddAspirePostgresDatabase` not found on builder | It extends the tuple from `AddAspirePostgres`. | Chain the calls. |
| Data lost after restart | `persistenceEnabled` false, or EventStoreDB memory database. | Enable persistence. |

## When to read the source

The module pages flag every code-versus-expectation difference found during documentation. If behavior still surprises you, the code in `src/Squirrel.<Module>` is short and readable, and issues are welcome in the repository.

## Next steps

- [Configuration](/guide/configuration)
- [Glossary](/guide/reference/glossary)
- [Package catalog](/guide/packages)
