---
title: Persistence patterns
description: How Squirrel's persistence layer is organized around repositories, unit of work and aggregates, and how to choose between EF Core PostgreSQL, MongoDB, Marten and EventStoreDB.
---

# Persistence patterns

Squirrel does not hide your database. It gives you a consistent set of contracts (repository, unit of work, transaction behavior, interceptors) and several adapters that implement them for different stores. This page explains the patterns and helps you choose an adapter.

## Core patterns

| Pattern | Purpose | Squirrel type |
| --- | --- | --- |
| Entity and aggregate | Consistency boundary that owns its invariants | `Entity<TId>`, `Aggregate<TId>` |
| Repository | Load and save aggregates without exposing the database | repository contracts in Abstractions |
| Unit of work | Commit all changes and events together | unit of work in [Core persistence](/guide/modules/core/persistence) |
| Transaction behavior | Wrap a command in a transaction | pipeline behavior for `ITxCommand` |
| Interceptors | Audit columns, soft delete, event collection | EF Core interceptors |
| Specification and paging | Reusable queries | paging types in [Commands and queries](/guide/modules/core/commands-and-queries) |
| Outbox | Reliable event publication | `IMessagePersistenceService` |

```mermaid
flowchart TB
    H[Command handler] --> R[Repository]
    R --> U[Unit of work]
    U --> DB[(Store)]
    U --> OB[Outbox messages]
    U --> EV[Domain events published]
```

## Choosing an adapter

| Adapter | Model | Strengths | Watch out for | Guide |
| --- | --- | --- | --- | --- |
| EF Core PostgreSQL | Relational, state-stored aggregates | Familiar, migrations, transactions, LINQ | Review the documented gaps, such as interceptors and `QueryOneAsync` | [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres) |
| MongoDB | Documents | Flexible schema, read models | Session handling and specification gaps | [MongoDB](/guide/modules/persistence-mongo) |
| Marten | Documents and events on PostgreSQL | One database for documents and events, projections | Session lifetime, options that are not applied | [Marten](/guide/modules/persistence-marten) |
| EventStoreDB | Event streams | Purpose-built event store, `$all` subscription | TLS and subscription option gaps | [EventStoreDB](/guide/modules/persistence-eventstoredb) |
| Azure PostgreSQL, Azure Cosmos DB | Placeholders | none yet | Package areas only | [Azure PostgreSQL](/guide/modules/persistence-efcore-azure-postgres), [Cosmos DB](/guide/modules/persistence-efcore-azure-cosmosdb) |

Decision guide:

```mermaid
flowchart TD
    A{Need full event history<br/>as source of truth?} -->|yes| B{Already on PostgreSQL?}
    B -->|yes| C[Marten]
    B -->|no| D[EventStoreDB]
    A -->|no| E{Relational data and transactions?}
    E -->|yes| F[EF Core PostgreSQL]
    E -->|no| G[MongoDB]
```

## State-based versus event-sourced

| | State-based | Event-sourced |
| --- | --- | --- |
| Source of truth | Current row or document | Sequence of events |
| History | Needs audit tables | Built in |
| Reads | Direct queries | Projections |
| Complexity | Lower | Higher |
| Concurrency | Row versions | Expected stream version |

Start state-based unless you need history, temporal queries, or event-driven projections. See [Event sourcing](/guide/concepts/event-sourcing).

## Concurrency and transactions

- **Optimistic concurrency**: use a version column (relational) or an expected stream version (events). Handle conflicts by retrying or returning a conflict problem.
- **Transactions**: apply them to commands only. Queries should not open transactions.
- **Long transactions**: avoid calling external services inside a transaction. Use the outbox.

## Mapping domain to storage

Keep persistence concerns out of the domain. Use private setters and parameterless constructors for ORM access, strongly typed ids with value converters, and configuration classes instead of attributes. See [Domain modeling](/guide/modules/core/domain-modeling).

## Usage scenarios

### 1. CRUD API on PostgreSQL

Aggregate, EF Core repository, unit of work, `ITxCommand` for writes, `AsNoTracking` queries.

### 2. Document read model on MongoDB

A projection handler updates Mongo documents from integration events, queries read from Mongo.

### 3. Event-sourced orders on Marten

Aggregates derive from `EventSourcedAggregate<TId>`, Marten stores streams, projections feed read models.

### 4. Switching stores

Contracts stay stable, so only registration and a repository implementation change. Test with the in-memory implementations first.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Changes not saved | No unit of work commit, or the handler is not a transactional command. |
| Events not published | Events are collected only from tracked aggregates. |
| Concurrency exceptions | Two writers use the same version. Retry. |

## Next steps

- [Core persistence](/guide/modules/core/persistence)
- [Event sourcing](/guide/concepts/event-sourcing)
- [Aspire integrations](/guide/modules/aspire-integrations) for local databases
