---
title: Glossary
description: Definitions of the terms used across the Squirrel documentation, from aggregate and outbox to composition root, projection and correlation id.
---

# Glossary

| Term | Definition | Read more |
| --- | --- | --- |
| Aggregate | A cluster of entities treated as one consistency boundary, changed only through its root. | [Domain modeling](/guide/modules/core/domain-modeling) |
| Aggregate store | Loads and stores event-sourced aggregates through an event store. | [Event sourcing](/guide/modules/core/event-sourcing) |
| At-least-once delivery | A message is delivered one or more times. Handlers must be idempotent. | [Events and messaging](/guide/concepts/events-and-messaging) |
| Behavior (pipeline behavior) | Code that wraps a handler in the Mediator pipeline. | [CQRS and the pipeline](/guide/concepts/cqrs-and-pipeline) |
| Business rule | A domain invariant checked before changing state. | [Domain modeling](/guide/modules/core/domain-modeling) |
| Causation id | Id of the message that caused the current one. | [Core messaging](/guide/modules/core/messaging) |
| Checkpoint | The stored position of a subscription, so it resumes after restart. | [EventStoreDB](/guide/modules/persistence-eventstoredb) |
| Command | A request to change state. | [Commands and queries](/guide/modules/core/commands-and-queries) |
| Composition root | The place where services are wired. In modules, one per module when isolated. | [Web modules](/guide/modules/web/modules) |
| Correlation id | Id shared by all messages of one logical operation. | [Observability](/guide/concepts/observability) |
| CQRS | Separating the model for changing state from the model for reading. | [CQRS and the pipeline](/guide/concepts/cqrs-and-pipeline) |
| Dead-letter queue | Holds messages that failed all retries. | [Wolverine](/guide/modules/wolverine) |
| Domain event | A fact raised by an aggregate, handled in-process in the same transaction. | [Events](/guide/modules/core/events) |
| Domain notification event | A post-commit event for handlers in the same service. | [Events](/guide/modules/core/events) |
| Envelope | Message payload plus metadata. | [Core messaging](/guide/modules/core/messaging) |
| Event sourcing | Persisting events as the source of truth and rebuilding state by replay. | [Event sourcing](/guide/concepts/event-sourcing) |
| Event store | Storage for event streams. | [EventStoreDB](/guide/modules/persistence-eventstoredb), [Marten](/guide/modules/persistence-marten) |
| Expected version | The stream version a writer expects, used for optimistic concurrency. | [Event sourcing](/guide/concepts/event-sourcing) |
| Idempotent | Repeating an operation has the same effect as doing it once. | [Events and messaging](/guide/concepts/events-and-messaging) |
| Integration event | An event published to other services. | [Events and messaging](/guide/concepts/events-and-messaging) |
| Instrumentation name | Name of the activity source and meter, from the `InstrumentationName` key. | [OpenTelemetry](/guide/modules/opentelemetry) |
| Liveness / readiness | `/alive` shows the process runs. `/health` shows it can serve. | [Health checks](/guide/modules/health-check) |
| Mediator | The source-generated library that dispatches commands, queries and notifications. | [Commands and queries](/guide/modules/core/commands-and-queries) |
| Module | A vertical slice with its own services, endpoints and data. | [Modular composition](/guide/concepts/modular-composition) |
| OTLP | OpenTelemetry Protocol, used to export traces, metrics and logs. | [OpenTelemetry](/guide/modules/opentelemetry) |
| Outbox | Messages stored in the same transaction as the business change and published afterwards. | [Events and messaging](/guide/concepts/events-and-messaging) |
| Problem details | RFC 9457 error response format. | [Web exception handling](/guide/modules/web/exception-handling) |
| Projection | A read model built from events. | [Event sourcing](/guide/concepts/event-sourcing) |
| Query | A request that reads data without side effects. | [Commands and queries](/guide/modules/core/commands-and-queries) |
| Repository | Abstraction for loading and saving aggregates. | [Persistence patterns](/guide/concepts/persistence-patterns) |
| Stream | The ordered events of one aggregate. | [Event sourcing](/guide/modules/core/event-sourcing) |
| Unit of work | Commits all changes and events as one operation. | [Core persistence](/guide/modules/core/persistence) |
| Value object | An immutable object compared by value. | [Domain modeling](/guide/modules/core/domain-modeling) |

## Next steps

- [Architecture](/guide/architecture)
- [Troubleshooting](/guide/reference/troubleshooting)
