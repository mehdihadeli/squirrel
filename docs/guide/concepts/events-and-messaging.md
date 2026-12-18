---
title: Events and messaging
description: Domain events, notification events and integration events in Squirrel, the transactional outbox, message envelopes and how Wolverine delivers messages, with the delivery guarantees to design for.
---

# Events and messaging

Services stay decoupled by reacting to facts instead of calling each other. Squirrel distinguishes three kinds of events and supports message persistence and broker adapters such as Wolverine. An outbox provides atomicity only when business changes and outgoing messages actually share a durable transaction; check the selected adapter and application configuration.

## Three kinds of events

| Kind | Type | Audience | When it runs | Reliability |
| --- | --- | --- | --- | --- |
| Domain event | `IDomainEvent` (`DomainEvent`) | Handlers in the same service | In the same transaction, before commit | Same transaction as the aggregate |
| Domain notification event | `IDomainNotificationEvent<T>` | Handlers in the same service that run after commit | After commit, from the message store | At least once |
| Integration event | `IIntegrationEvent` (`IntegrationEvent`) | Other services | After commit, through the outbox and broker | At least once |

```mermaid
flowchart LR
    A[Aggregate method] -->|AddDomainEvents| DE[Domain event]
    DE --> H1[In-process handlers, same transaction]
    DE --> MAP[Event mappers]
    MAP --> NE[Notification event]
    MAP --> IE[Integration event]
    NE --> OB[(Outbox / message store)]
    IE --> OB
    OB -->|after commit| BR[Broker or local queue]
    BR --> H2[Handlers in this or other services]
```

Rule of thumb:

- Need to change another aggregate **atomically**? Domain event handler, same transaction.
- Need to do a side effect (send email, update a cache) after the commit? Notification event.
- Need another service to know? Integration event.

## The outbox pattern

Publishing directly to a broker inside a request has a dual-write problem: the database commit and the broker publish can disagree after a crash. The outbox solves it:

1. The handler changes state and the framework adds outgoing messages to a message store **in the same database transaction**.
2. The transaction commits, or none of it does.
3. A separate process reads the store and publishes to the broker, marking messages as sent.

This gives **at least once** delivery. A consumer can receive a message twice, so consumers must be idempotent (deduplicate on the envelope `MessageId`, or make the effect repeatable).

In Squirrel, `DomainEventPublisher` uses `IMessagePersistenceService`, see [Core events](/guide/modules/core/events). The Wolverine adapters provide the delivery side, see [Wolverine](/guide/modules/wolverine) and [Wolverine InMemory](/guide/modules/wolverine-inmemory). Registering an event mapper or enabling a flag alone does not prove that the database and message store share a transaction; verify the provider's actual persistence and delivery configuration.

## Catalog product example

The Food Delivery Catalogs service provides a practical model for separating responsibilities:

1. A versioned product endpoint converts incoming fields into domain values and dispatches `CreateProduct` through the command bus.
2. Its handler uses category, brand and supplier checkers, adds the product to the catalog context and saves changes.
3. `ProductEventMapper` maps product-created and stock-change domain events to versioned integration contracts. It also maps a product update and can produce an internal creation notification.
4. The product Wolverine topology explicitly configures publication for product-created, stock-debited and stock-replenished messages. A mapping does not by itself establish the topology for every mapped type.

This example uses the Food Delivery project's `BuildingBlocks` APIs. Translate it to the Squirrel package contracts rather than copying its namespaces or assuming identical infrastructure. For each event, test the full transaction, mapping, configured transport and consumer behavior, including a failed publish and a duplicate delivery.

## Envelopes and metadata

Payloads are wrapped in `MessageEnvelope<T>` with metadata: message id, correlation id, causation id, type name, headers and timestamps. Correlation ids tie together all messages from one request, which is how logs and traces from several services line up. See [Core messaging](/guide/modules/core/messaging).

> [!WARNING]
> `Message.MessageId` on the payload is computed on every read, so use the envelope's `Metadata.MessageId` for deduplication.

## Delivery guarantees to design for

| Concern | Guidance |
| --- | --- |
| Duplicates | Make handlers idempotent. Store processed message ids if the effect is not naturally repeatable. |
| Ordering | Do not assume global order. Order per key is only as good as the broker and queue configuration. |
| Poison messages | Configure retries and a dead-letter queue in the broker adapter. |
| Schema evolution | Add fields, do not rename or remove. Version event types if needed. |
| Large payloads | Send ids, not full documents. |
| Failures in handlers | Throw so the transport retries. Do not swallow exceptions. |

## Local versus distributed

| Mode | Package | Use |
| --- | --- | --- |
| In-process | `Squirrel.Integration.Wolverine.InMemory` | Modular monolith, tests, local development, optional PostgreSQL durability. |
| Distributed | `Squirrel.Integration.Wolverine` | Several services over RabbitMQ. |

Switching between them is a registration change, the handlers and events stay the same.

## Usage scenarios

### 1. Send a welcome email after registration

Raise `UserRegistered` in the aggregate, map it to a notification event, and send the email in its handler after commit. See [Email](/guide/modules/email).

### 2. Tell the billing service an order was placed

Map `OrderPlaced` to an `OrderPlacedIntegrationEvent` in the orders service. Billing consumes it. Configure and verify a durable transactional outbox on the publishing side so broker outages can be retried after commit.

### 3. Update a read model

Handle the event and update a projection or cache. With event sourcing, read projections do this automatically, see [Event sourcing](/guide/concepts/event-sourcing).

### 4. Local-first development

Use Wolverine InMemory in tests and development, and the RabbitMQ adapter in production. See the [Handle events locally tutorial](/tutorials/local-messaging).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Handler runs twice | At-least-once delivery. Make it idempotent. |
| Message never delivered | Outbox processor not running, or the transaction never committed. |
| Integration event missing | The mapper returned `null` or the domain event lacks the marker interface. |
| Notification wrapper throws | The abstract wrapper path is not usable, use a mapper instead, see [Core events](/guide/modules/core/events). |

## Next steps

- [Core events](/guide/modules/core/events)
- [Core messaging](/guide/modules/core/messaging)
- [Wolverine](/guide/modules/wolverine)
- [Handle events locally](/tutorials/local-messaging)
