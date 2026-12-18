---
title: Abstractions interface reference
description: Member-level reference for every public interface, record and enum in Squirrel.Abstractions, grouped by namespace, with constraints and implementers.
---

# Abstractions interface reference

This page lists the public types of `Squirrel.Abstractions` by namespace, with their members, generic constraints and the class that implements each one in this repository. It documents the package `Squirrel.Abstractions`; the runtime package `Squirrel.Core` is published as `Squirrel.CoreKit`.

## At a glance

- **Package:** `Squirrel.Abstractions`
- **Install:** `dotnet add package Squirrel.Abstractions`
- **Registration:** none; implementations are registered by the runtime modules
- **Overview:** [Abstractions](/guide/modules/abstractions)

The Mediator types `IRequest<T>`, `IRequestHandler<,>`, `INotification`, `INotificationHandler<T>`, `IStreamRequest<T>`, `IStreamRequestHandler<,>` and `Unit` come from the `Mediator` namespace (`Mediator.Abstractions`).

## How the type families relate

```mermaid
classDiagram
    class IRequest
    class INotification
    class IMessage
    class ICommand
    class IQuery
    class IEvent
    class IDomainEvent
    class IIntegrationEvent
    class IAsyncCommand
    IRequest <|-- ICommand
    IRequest <|-- IQuery
    INotification <|-- IEvent
    IEvent <|-- IDomainEvent
    IMessage <|-- IIntegrationEvent
    IMessage <|-- IAsyncCommand
```

Commands and queries are in-process requests. Domain events are in-process notifications. Integration events and asynchronous commands are messages that can cross a process boundary.

## Squirrel.Abstractions (root)

| Type | Kind | Members |
| --- | --- | --- |
| `FilterModel` | record | `FieldName` (string), `Comparision` (string), `FieldValue` (string). Positional record describing one filter clause. |

## Squirrel.Abstractions.Commands

| Type | Declaration | Purpose |
| --- | --- | --- |
| `ICommandBase` | marker | Base marker for all commands. |
| `ICommand` | extends `ICommand<Unit>` | A command with no result. |
| `ICommand<TResponse>` | extends `IRequest<TResponse>`, `ICommandBase`; `TResponse : notnull` | A command returning `TResponse`. |
| `ICommandHandler<TCommand>` | extends `ICommandHandler<TCommand, Unit>`; `TCommand : ICommand<Unit>` | Handler for result-less commands. |
| `ICommandHandler<TCommand, TResponse>` | extends `IRequestHandler<TCommand, TResponse>`; `TCommand : ICommand<TResponse>`, `TResponse : notnull` | Handler for commands with a result. |
| `ITxCommand`, `ITxCommand<T>` | extend `ICommand<T>` and `ITxRequest`; `T : notnull` | A command that should run inside a transaction. |
| `IInternalCommand` | extends `ICommand` | Command stored and executed later. Members: `InternalCommandId` (Guid), `OccurredOn` (DateTime), `Type` (string). |
| `IInternalCommandMapper` | interface | `MapToInternalCommands(IReadOnlyList<IDomainEvent>)` and `MapToInternalCommand(IDomainEvent)`; both may return null entries. |
| `IAsyncCommand` | extends `IMessage` | A command sent through a message broker. |
| `IAsyncCommandBus` | interface | `SendExternalAsync<TCommand>(TCommand, CancellationToken)`; `TCommand : class, IAsyncCommand`. |
| `ICommandBus` | extends `IAsyncCommandBus` | In-process dispatch and scheduling (below). |

`ICommandBus` members:

| Member | Returns | Notes |
| --- | --- | --- |
| `SendAsync<TResult>(ICommand<TResult>, CancellationToken)` | `Task<TResult>` | `TResult : notnull`. |
| `SendAsync(ICommand, CancellationToken)` | `Task` | For commands without a result. |
| `ScheduleAsync(IInternalCommand, CancellationToken)` | `Task` | Schedules one internal command. |
| `ScheduleAsync(IInternalCommand[], CancellationToken)` | `Task` | Schedules several. |

Implemented by `CommandBus` and `AsyncCommandBus` in Squirrel.Core. See [Commands and queries](/guide/modules/core/commands-and-queries).

## Squirrel.Abstractions.Queries

| Type | Declaration | Purpose |
| --- | --- | --- |
| `IQueryBase`, `IStreamQueryBase` | markers | Base markers. |
| `IQuery<TResponse>` | extends `IQueryBase`, `IRequest<TResponse>`; `TResponse : notnull` | A read request. |
| `IStreamQuery<T>` | extends `IStreamQueryBase`, `IStreamRequest<T>`; `T : notnull` | A read request returning an async sequence. |
| `IQueryHandler<TQuery, TResponse>` | extends `IRequestHandler<TQuery, TResponse>` | Handler for a query. |
| `IStreamQueryHandler<TQuery, TResponse>` | extends `IStreamRequestHandler<TQuery, TResponse>` | Handler for a stream query. |
| `IItemQuery<TId, TResponse>` | extends `IQuery<TResponse>`; `TId : struct`, `TResponse : notnull` | Lookup by id. Members: `Includes` (`IList<string>`), `Id` (`TId`). |
| `IPageQuery<TResponse>` | extends `IPageRequest`, `IQuery<TResponse>` | Paged query. |
| `IQueryBus` | interface | Dispatch (below). |

`IQueryBus` members:

| Member | Returns |
| --- | --- |
| `SendAsync<TResponse>(IQuery<TResponse>, CancellationToken)` | `ValueTask<TResponse>` |
| `SendAsync<TResponse>(IStreamQuery<TResponse>, CancellationToken)` | `IAsyncEnumerable<TResponse>` |

Both require `TResponse : notnull`. Implemented by `QueryBus` in Squirrel.Core.

## Squirrel.Abstractions.Core

### Identity generation

`IIdGenerator<out TId>` has one member, `TId New()`. `GuidIdGenerator` in Squirrel.Core implements it for `Guid`.

### Paging

| Type | Members |
| --- | --- |
| `IPageRequest` | `PageNumber`, `PageSize` (int, init), `Filters`, `SortOrder` (string, nullable, init), and a default `Deconstruct(out pageNumber, out pageSize, out filters, out sortOrder)`. |
| `IPageList<T>` (`T : class`) | `Items` (`IReadOnlyList<T>`), `TotalCount`, `PageNumber`, `PageSize`, `CurrentPageSize`, `CurrentStartIndex`, `CurrentEndIndex`, `TotalPages`, `HasPrevious`, `HasNext`, and `MapTo<TR>(Func<T, TR>)` returning `IPageList<TR>`. |

`PageList` and `PageRequest` implementations live in Squirrel.Core.

### Diagnostics (Squirrel.Abstractions.Core.Diagnostics)

| Type | Members |
| --- | --- |
| `CreateActivityInfo` | class: required `Name`, `Tags` (dictionary, empty by default), `ParentId`, `Parent` (`ActivityContext?`), required field `ActivityKind` (initialized to `Internal`). |
| `IActivityRunner` | `CreateAndStartActivity(CreateActivityInfo)`, `ExecuteActivityAsync(info, Func<Activity?, CancellationToken, Task>, ct)` and a generic overload returning `Task<TResult?>`. |
| `IDiagnosticsProvider` (disposable) | `InstrumentationName`, `ActivitySource`, `Meter`, `AddCustomActivityListener(ActivityListener)`, `AddEmptyListener()`. |

`AddEmptyListener()` creates a listener that samples every activity so that `ActivitySource.CreateActivity()` never returns null, which is useful in unit tests. Implemented by `ActivityRunner` and `DiagnosticsProvider` in Squirrel.Core. See [Diagnostics](/guide/modules/core/diagnostics).

## Squirrel.Abstractions.Domain

### Identity records

| Type | Notes |
| --- | --- |
| `IIdentity<out TId>` | Exposes `Value`. |
| `Identity<TId>` | Abstract record with `Value` (init) and an implicit conversion to `TId`. `ToString()` returns the type name, not the value. `Identity` is the `long` shortcut. |
| `AggregateId<T>` | Record deriving from `Identity<T>`; factory `CreateAggregateId(T)`; implicit conversion to `T`. `AggregateId` is the `long` shortcut. |
| `EntityId<T>` | Record deriving from `Identity<T>`; factory `Of(T)`; implicit conversion to `T` (throws on null). `EntityId` is the `long` shortcut. |

### Entities and aggregates

| Type | Declaration |
| --- | --- |
| `IHaveIdentity` / `IHaveIdentity<TId>` | `object Id` / `TId Id`. |
| `IHaveCreator` | `Created` (DateTime), `CreatedBy` (int?). |
| `IHaveAudit` | extends `IHaveCreator`; adds `LastModified` (DateTime?), `LastModifiedBy` (int?). |
| `IHaveSoftDelete` | marker. |
| `IHaveAggregateVersion` | `OriginalVersion` (long), used for optimistic concurrency. |
| `IEntity<TId>` | extends `IHaveIdentity<TId>`, `IHaveCreator`. Also `IEntity<TIdentity, TId>` and non-generic `IEntity` (identity `EntityId`). |
| `IAuditableEntity<TId>` | extends `IEntity<TId>`, `IHaveAudit`; also two-parameter and non-generic forms. |
| `IAggregateBase` | `AddDomainEvents`, `HasUncommittedDomainEvents`, `DequeueUncommittedDomainEvents`, `GetUncommittedDomainEvents`, `ClearDomainEvents`, `CheckRule(IBusinessRule)`. |
| `IAggregate<TId>` | extends `IEntity<TId>`, `IAggregateBase`; also two-parameter and non-generic forms (identity `AggregateId`, `long`). |
| `IBusinessRule` | `Message` (string), `Status` (int), `IsBroken()`. |
| `IBusinessRuleWithExceptionType<TException>` | `TException Exception`, `IsBroken()`; `TException : Exception`. |

`DequeueUncommittedDomainEvents()` returns the pending events and clears them; `GetUncommittedDomainEvents()` returns them without clearing. `Aggregate<TId>` in Squirrel.Core implements this contract. See [Domain modeling](/guide/modules/core/domain-modeling).

### Event-sourced aggregates

| Type | Declaration |
| --- | --- |
| `IHaveEventSourcedAggregateVersion` | extends `IHaveAggregateVersion`; adds `CurrentVersion` (long). |
| `IEventSourcedAggregate<TId>` | extends `IEntity<TId>`, `IHaveEventSourcingAggregate`; also two-parameter and non-generic forms. |
| `IHaveEventSourcingAggregate` (in `Persistence.EventStore`) | extends `IHaveAggregateStateProjection`, `IAggregateBase`, `IHaveEventSourcedAggregateVersion`; adds `LoadFromHistory(IEnumerable<IDomainEvent>)`. |
| `IHaveAggregateStateProjection` | `When(object)` applies a new event without changing the version; `Fold(object)` restores state from stored events and advances the version. |

See [Event sourcing](/guide/modules/core/event-sourcing).

## Squirrel.Abstractions.Events

| Type | Declaration | Purpose |
| --- | --- | --- |
| `IEvent` | extends `INotification` | `EventId` (Guid), `EventVersion` (long), `OccurredOn` (DateTime), `TimeStamp` (DateTimeOffset), `EventType` (string). |
| `IDomainEvent` | extends `IEvent` | `AggregateId` (dynamic), `AggregateSequenceNumber` (long), `WithAggregate(dynamic aggregateId, long version)`. |
| `IDomainNotificationEvent<TDomainEvent>` | extends `IEvent`; `TDomainEvent : IDomainEvent` | Wraps a domain event (`DomainEvent`) so a handler outside the aggregate can react. |
| `IEventHandler<TEvent>` | extends `INotificationHandler<TEvent>` | Base event handler. |
| `IDomainEventHandler<TEvent>` | extends `IEventHandler<TEvent>`; `TEvent : IDomainEvent` | Handles domain events. |
| `IDomainNotificationEventHandler<TNotificationEvent, TDomainEvent>` | extends `IEventHandler<TNotificationEvent>` | Handles notification events. |
| `IDomainEventPublisher` | interface | `PublishAsync<T>(T, ct)` and `PublishAsync<T>(IEnumerable<T>, ct)`; `T : class, IDomainEvent`. |
| `IDomainNotificationEventPublisher` | interface | Same two overloads for `IDomainNotificationEvent<T>`. |
| `IDomainEventsAccessor`, `IDomainEventContext` | interfaces | Each exposes `DequeueUncommittedDomainEvents()`. |
| `IAggregatesDomainEventsRequestStorage` | interface | Per-request store: `AddEventsFromAggregate<TAggregate>`, `AddEvents`, `GetAllUncommittedEvents`, `DequeueUncommittedDomainEvents`, `ClearDomainEvents`. |
| `IDomainNotificationEventMapper` | interface | `MapToDomainNotificationEvent(IDomainEvent)` returns a nullable notification. |
| `IIntegrationEventMapper` | interface | `MapToIntegrationEvent(IDomainEvent)` returns a nullable `IIntegrationEvent`. |
| `IEventMapper` | extends both mappers | Combined mapper. |
| `IHaveNotificationEvent` | marker | Tags a domain event that has a notification. |
| `IInternalEventBus` | interface | In-memory publishing (below). |

`IInternalEventBus` overloads: `Publish<T>(T, ct)` and `Publish<T>(IEnumerable<T>, ct)` for `T : class, IEvent`; `Publish(IMessageEnvelopeBase, ct)` and `Publish<T>(IMessageEnvelope<T>, ct)` for events consumed from a broker; `Publish(IStreamEventEnvelopeBase, ct)` and `Publish<T>(IStreamEventEnvelope<T>, ct)` for events read from an event store. Its methods are named `Publish` and take a required token, unlike the publisher interfaces above.

Implemented in Squirrel.Core by `InternalEventBus`, `DomainEventPublisher` and `DomainNotificationEventPublisher`. See [Events](/guide/modules/core/events).

## Squirrel.Abstractions.Messages

### Messages and envelopes

| Type | Members |
| --- | --- |
| `IMessage` | `MessageId` (Guid), `Created` (DateTime). |
| `IIntegrationEvent` | extends `IMessage`. |
| `IHaveExternalEvent` | marker. |
| `IMessageEnvelopeBase` | `Message` (object), `Metadata` (`MessageEnvelopeMetadata`). |
| `IMessageEnvelope<T>` | extends the base; adds typed `Message`; `T : class, IMessage`. |
| `IStreamEventEnvelopeBase` | `Data` (object), `Metadata` (`StreamEventMetadata?`). |
| `IStreamEventEnvelope<T>` | adds typed `Data`; `T : class, IDomainEvent`. |
| `MessageEnvelopeMetadata` | record: `MessageId`, `CorrelationId`, `MessageType`, `Name`, `CausationId` (Guid?), plus `Headers` (dictionary), `Created` and `CreatedUnixTime`. |
| `StreamEventMetadata` | record: `EventId` (string), `StreamPosition` (ulong), `LogPosition` (ulong?), optional `PropagationContext`. |
| `ContextItems` | class: `AddItem(key, value)` (ignores an existing key) and `TryGetItem<T>(key)`. |

> [!NOTE]
> `MessageEnvelopeMetadata.Created` is initialized with `DateTime.Now` and `CreatedUnixTime` with `DateTimeOffset.Now`. Both are local time stamps, not UTC.

### Handlers and publishers

| Type | Members |
| --- | --- |
| `IMessageHandler<TMessage>` | `Task Handle(TMessage, ct)`. |
| `IMessageEnvelopeHandler<TMessage>` | `Task Handle(IMessageEnvelope<TMessage>, ct)`. |
| `IStreamEnvelopeHandler<TStreamEvent>` | `Task Handle(IStreamEventEnvelope<TStreamEvent>, ct)`. |
| `IMessagePublisher` | `Publish<TMessage>(message, ct)`, `Publish<TMessage>(envelope, ct)`, `Publish<TStreamEvent>(streamEnvelope, ct)`. |
| `IBusPublisher` | `PublishAsync` overloads for a message or envelope, each with an optional `exchangeOrTopic` and `queue`; also one for `IMessageEnvelopeBase`. |
| `IBusDirectPublisher` | `PublishAsync` for envelopes only, with optional `exchangeOrTopic` and `queue` overloads. |
| `IExternalEventBus` | extends `IBusPublisher`; the contract your code uses to publish integration events. |
| `IMessageMetadataAccessor` | `GetCorrelationId()` returns the current correlation id and generates one when absent; `GetCautionId()` returns a nullable Guid. |
| `IMessagingTestHarness` | `AddConsumeMessage`, `AddPublishedMessage`, `WaitForPublishedMessage<T>()`, `WaitForConsumedMessage<T>()`, `IsConsumedMessage<T>()`, `IsPublishedMessage<T>()`; `T : IMessage`. |

### Outbox and inbox

`IMessagePersistenceService` (`Squirrel.Abstractions.Messages.MessagePersistence`) stores messages before dispatch so that publishing is atomic with the business transaction:

| Member | Purpose |
| --- | --- |
| `AddPublishMessageAsync(IMessageEnvelopeBase, ct)` | Store an outgoing message (outbox). |
| `AddReceivedMessageAsync<TMessage>(envelope, Func<IMessageEnvelopeBase, Task> dispatchAction, ct)` | Store an incoming message and run the dispatch action (inbox). |
| `AddInternalMessageAsync<TInternalCommand>(command, ct)` | Store an internal command; `TInternalCommand : IInternalCommand`. |
| `AddNotificationAsync<TDomainNotification>(notification, ct)` | Store a domain notification event. |

Implemented by `NullMessagePersistenceService` in Squirrel.Core (a no-op default) and by the Wolverine integration modules (`WolverineMessagePersistenceService`, `WolverineInMemoryMessagePersistenceService`). `NullExternalEventBus` and `NullIBusDirectPublisher` are the matching no-op defaults. See [Messaging](/guide/modules/core/messaging).

## Squirrel.Abstractions.Persistence

### Repositories and unit of work

| Type | Members and constraints |
| --- | --- |
| `IReadRepository<TEntity, TId>` | `TEntity : class, IEntity<TId>`. `FindByIdAsync`, `FindOneAsync`, `FindAsync`, `GetAllAsync` (plain, with `ISpecification<TEntity>`, or projected with `ISpecification<TEntity, TResult>`), `FirstOrDefaultAsync`, `SingleOrDefaultAsync`, `CountAsync`, `AnyAsync`, `ProjectBy`, and two `GetByPageFilter` overloads returning `IPageList<T>`. |
| `IWriteRepository<TEntity, TId>` | `AddAsync`, `UpdateAsync`, `DeleteAsync` (by entity or predicate), `DeleteRangeAsync`, `DeleteByIdAsync`. |
| `IRepository<TEntity, TId>` | combines both and `IDisposable`. `IRepository<TEntity>` fixes `TId` to `long`. |
| `IUnitOfWork` | disposable; `BeginTransactionAsync`, `SaveChangesAsync`. `IUnitOfWork<TContext>` adds `Context` (`TContext : class`). |
| `ITransactionAble` | `BeginTransactionAsync`, `RollbackTransactionAsync`, `CommitTransactionAsync`. |
| `ITxDbContextExecution` | `ExecuteTransactionalAsync(Func<Task>, ct)` and a generic overload returning `T`. |
| `ITxRequest` | marker used by `ITxCommand`. |
| `IEventRepository<TContext, TEvent>` | `InsertEvent`, `InsertRangeEvent`, `UpdateEvent`, `UpdateRangeEvent`, `DeleteEvent`, `DeleteRangeEvent`; `TEvent : IEvent`. |

Repository read methods take `Expression<Func<TEntity, bool>>` predicates or Ardalis `ISpecification` objects. `GetByPageFilter` takes an `IPageRequest`, an optional sort expression and predicate, and returns an `IPageList<T>`.

### Seeding and migration

| Type | Members |
| --- | --- |
| `IDataSeeder<TContext>` | `SeedAsync(TContext)`; `TContext : DbContext`. |
| `ITestDataSeeder` | `SeedAsync()`. |
| `IMigrationSchema` | `ExecuteAsync(CancellationToken)`. |
| `IDbExecutors` | `Register(IServiceCollection)`. |
| `IDbFacadeResolver` | `Database` (`DatabaseFacade`). |

### EF Core (Squirrel.Abstractions.Persistence.EfCore)

| Type | Members |
| --- | --- |
| `IDbContext` | extends `ITxDbContextExecution`, `IRetryDbContextExecution`; `Set<TEntity>()`, `BeginTransactionAsync(IsolationLevel, ct)`, `CommitTransactionAsync`, `RollbackTransactionAsync`, `SaveEntitiesAsync`, `SaveChangesAsync`. |
| `IEfRepository<TEntity, TId>` | extends `IRepository<TEntity, TId>`; adds `GetInclude` and `GetIncludeAsync` with include delegates and an optional `withTracking` flag (default true). |
| `IEfUnitOfWork` | extends `IUnitOfWork`, `ITransactionAble`, `ITxDbContextExecution`, `IRetryDbContextExecution`. `IEfUnitOfWork<TContext>` adds `DbContext`; `TContext : DbContext`. |
| `IRetryDbContextExecution` | `RetryOnExceptionAsync(Func<Task>)` and a generic overload. |
| `IConnectionFactory` | disposable; `GetOrCreateConnectionAsync()` returns a `DbConnection`. |
| `IPageRepository<TEntity, TKey>` | empty marker interface; a `Guid` shortcut exists. |

`EfRepositoryBase` and `EfUnitOfWork` in Squirrel.Core implement the repository and unit of work contracts. See [Persistence](/guide/modules/core/persistence).

### MongoDB (Squirrel.Abstractions.Persistence.Mongo)

| Type | Members |
| --- | --- |
| `IMongoDbContext` | disposable; `GetCollection<T>(string? name = null)`, `SaveChangesAsync`, `BeginTransactionAsync`, `CommitTransactionAsync`, `RollbackTransaction`, `AddCommand(Func<Task>)`. |
| `IMongoRepository<TEntity, TId>` | extends `IRepository<TEntity, TId>`. |
| `IMongoUnitOfWork<TContext>` | extends `IUnitOfWork<TContext>`; `TContext : class, IMongoDbContext`. |

Note that the Mongo context names its rollback method `RollbackTransaction` (without `Async`). Implemented by `MongoRepositoryBase` and `MongoUnitOfWork` in `Squirrel.Persistence.Mongo`.

### Event store (Squirrel.Abstractions.Persistence.EventStore)

| Type | Members |
| --- | --- |
| `IEventStore` | `StreamExists`, `GetStreamEventsAsync` (two overloads, optional `StreamReadPosition`, optional `maxCount`), `AppendEventAsync` (with or without `ExpectedStreamVersion`), `AppendEventsAsync`, `AggregateStreamAsync<TAggregate, TId>` (two overloads, `fold` delegate), `CommitAsync`. |
| `IAggregateStore` | `GetAsync<TAggregate, TId>`, `StoreAsync<TAggregate, TId>` (with or without an expected version), `Exists<TAggregate, TId>`. Constraint: `TAggregate : class, IEventSourcedAggregate<TId>, new()`. |
| `AppendResult` | record `(GlobalPosition, NextExpectedVersion)`; static `None` is `(0, -1)`. |
| `ExpectedStreamVersion` | record `(Value)`; static `NoStream` is -1 and `Any` is -2. |
| `StreamReadPosition` | record `(Value)`; static `Start` is 0. |
| `StreamTruncatePosition` | record `(Value)`. |
| `IHaveReadProjection` | `ProjectAsync<T>(IStreamEventEnvelope<T>, ct)`; `T : class, IDomainEvent`. |
| `IReadProjectionPublisher` | `PublishAsync` for a base or typed stream envelope. |

Implemented by `InMemoryEventStore` in Squirrel.Core, `MartenEventStore` in `Squirrel.Persistence.Marten` and `EventStoreDbEventStore` in `Squirrel.Persistence.EventStoreDB`. See [Event sourcing](/guide/modules/core/event-sourcing).

## Squirrel.Abstractions.Caching

| Type | Members |
| --- | --- |
| `ICacheService` | `GetAsync<T>(key, ct)`, `GetOrCreateAsync<T>(key, Func<CancellationToken, ValueTask<T>> factory, tags, localExpiration, distributedExpiration, ct)`, `SetAsync<T>(key, value, tags, localExpiration, distributedExpiration, ct)`, `ExistsAsync`, `RemoveAsync`, `RemoveByTagsAsync(IEnumerable<string>, ct)`. Expirations and tags are optional; omitted expirations fall back to configuration. |
| `ICacheRequest<TRequest, TResponse>` | `TRequest : IRequest<TResponse>`. `AbsoluteExpirationRelativeToNow` and `AbsoluteLocalCacheExpirationRelativeToNow` (TimeSpan?), `Prefix`, `CacheKey(TRequest)`. |
| `IStreamCacheRequest<TRequest, TResponse>` | Same members for `IStreamRequest<TResponse>`. |
| `ICacheQuery<TRequest, TResponse>` | extends `IQuery<TResponse>`, `ICacheRequest<TRequest, TResponse>`; `TResponse : class`, `TRequest : IQuery<TResponse>`. |
| `IInvalidateCacheRequest<TRequest, TResponse>` | `Prefix`, `CacheKeys(TRequest)`. `IInvalidateCacheRequest<TRequest>` fixes the response to `Unit`. |
| `IStreamInvalidateCacheRequest<TRequest, TResponse>` | Same members for stream requests. |
| `IRedisPubSubService` | `PublishAsync<T>(channelName, message)`, `PublishAsync<T>(message)`, `SubscribeAsync<T>(channelName, handler)`, `SubscribeAsync<T>(handler)`, `SubscribeWithChannelAsync<T>(handler)`; handlers are `Func<string, T, Task>`. When the channel name is omitted it is derived from the message type. |
| `CacheSerializationType` | enum: `Json` = 0, `MessagePack` = 1. |

Implemented by `CacheService` and `RedisPubSubService` in `Squirrel.Caching`. See [Caching](/guide/modules/caching).

## Squirrel.Abstractions.Scheduler

| Type | Members |
| --- | --- |
| `ICommandScheduler` | `ScheduleAsync` for one or several `IInternalCommand` (immediately, or at a `DateTimeOffset` with an optional description) and `ScheduleRecurringAsync(command, name, cronExpression, description)`. |
| `IMessageScheduler` | `ScheduleAsync(IMessage, ct)` and `ScheduleAsync(IMessage[], ct)`. |
| `IScheduler` | extends both; adds overloads taking a `ScheduleSerializedObject` with a `DateTimeOffset` or `TimeSpan` delay, and a recurring overload. |
| `ScheduleSerializedObject` | class built from `fullTypeName`, `data`, `additionalDescription`, `assemblyName`; `ToString()` returns the short type name plus the description. |

`NullCommandScheduler` in Squirrel.Core is the only implementation in this repository and does nothing. Register a real scheduler to make scheduled commands run.

## Squirrel.Abstractions.Serialization

| Type | Members |
| --- | --- |
| `ISerializer` | `ContentType`, `Serialize(object)`, `Deserialize<T>(string)`, `Deserialize(string, Type?)`. |
| `IMessageSerializer` | `ContentType`, `Serialize` for `IMessageEnvelopeBase` or `IMessageEnvelope<T>`, `Deserialize(string, Type? messageType)` and `Deserialize<T>(string)`. |

Implemented by Newtonsoft serializers in Squirrel.Core and MemoryPack serializers in `Squirrel.Serialization`. See [Serialization](/guide/modules/serialization).

## Squirrel.Abstractions.Types

`ITypeList<in TBaseType>` extends `IList<Type>` and restricts the types that can be added. Members: `Add<T>()`, `TryAdd<T>()` (adds only if absent), `Contains<T>()`, `Remove<T>()`; `T : TBaseType`. `ITypeList` is the shortcut with `object` as base type.

## Squirrel.Abstractions.Web

### Modules and gateway

| Type | Members |
| --- | --- |
| `IModuleConfiguration` | `AddModuleServices(WebApplicationBuilder)`, `ConfigureModule(WebApplication)` (returns `Task<WebApplication>`), `MapEndpoints(IEndpointRouteBuilder)`. |
| `ISharedModulesConfiguration` | `AddSharedModuleServices`, `ConfigureSharedModule`, `MapSharedModuleEndpoints`. |
| `ICompositionRoot` | `ServiceProvider`, `ModuleDefinition` (`IModuleConfiguration`), `CreateScope()`. |
| `IGatewayProcessor<TModule>` | `TModule : class, IModuleConfiguration`. `ExecuteScopeAsync` (two overloads), `SendCommandAsync` (with a response or for `ICommand`), `ExecuteCommand`, `SendQueryAsync`, `ExecuteQuery`, `Publish(Func<IExternalEventBus, Task>)`. |
| `IProblemDetailMapper` | `GetMappedStatusCodes(Exception?)` returns an int status code. |
| `IRequestStorage` | `Set<T>(key, value)` (`T : notnull`) and `Get<T>(key)`. |

`IGatewayProcessor<TModule>` is implemented by `GatewayProcessor<TModule>` in `Squirrel.Web`. It runs commands, queries and publishing through the scope of the module identified by `TModule`, so one module can call another without sharing its services.

### Minimal API endpoints

| Type | Members and constraints |
| --- | --- |
| `IMinimalEndpointDefinition` | `MapEndpoint(IEndpointRouteBuilder)` returns the builder. |
| `IMinimalEndpoint` | `GroupName`, `PrefixRoute`, `Version` (double), `MapEndpoint(IEndpointRouteBuilder)` returns `RouteHandlerBuilder`. |
| `IMinimalEndpoint<TResult>` | `HandleAsync(HttpContext)`. |
| `IMinimalEndpoint<TRequest, TResult>` | `HandleAsync(HttpContext, TRequest, CancellationToken)`. |
| `IMinimalEndpoint<TRequest, TDependency, TResult>` and the variants with two and three dependencies | The same, with the dependencies as extra parameters before the token. |
| `IHttpCommand<TRequest>` / `IHttpCommand` | Parameter bag with `HttpContext`, `ICommandBus`, `CancellationToken` (and `Request` for the generic form), all `init`. |
| `IHttpQuery` | Parameter bag with `HttpContext`, `IQueryBus`, `CancellationToken`. |
| `ICommandMinimalEndpoint<TRequest, TRequestParameters, ...>` | `TRequestParameters : IHttpCommand<TRequest>`. Takes zero to four `IResult` type arguments; with two or more the handler returns `Results<...>`. The handler parameter is marked `[AsParameters]`. |
| `IQueryMinimalEndpoint<TRequestParameters, ...>` | `TRequestParameters : IHttpQuery`. Same shape for queries. |

Endpoints are discovered by assembly scanning for `IMinimalEndpoint` and mapped by `MinimalApiExtensions` in `Squirrel.Web`. See [Web](/guide/modules/web).

## Usage scenarios

None of these contracts has options or environment variables; each scenario shows a different way to implement or consume them.

### Query handler with paging

Use this for list endpoints. `IPageQuery<TResponse>` already carries `PageNumber`, `PageSize`, `Filters` and `SortOrder`, so the handler passes the request straight to a repository.

```csharp
using Squirrel.Abstractions.Core.Paging;
using Squirrel.Abstractions.Persistence;
using Squirrel.Abstractions.Queries;

namespace Orders.Application;

public sealed record OrderSummary(long Id, decimal Total);

public sealed record ListOrders(int PageNumber, int PageSize, string? Filters, string? SortOrder)
    : IPageQuery<IPageList<OrderSummary>>;

public sealed class ListOrdersHandler(IReadRepository<Order, long> orders)
    : IQueryHandler<ListOrders, IPageList<OrderSummary>>
{
    public async ValueTask<IPageList<OrderSummary>> Handle(ListOrders query, CancellationToken cancellationToken)
    {
        var page = await orders.GetByPageFilter<long>(query, sortExpression: o => o.Id, cancellationToken: cancellationToken);
        return page.MapTo(o => new OrderSummary(o.Id, o.Total));
    }
}
```

Why this configuration: `IPageQuery<TResponse>` extends `IPageRequest`, so the query object itself is the paging argument. `TResponse : notnull` and `IPageList<T>` requires a reference type, which `OrderSummary` satisfies. `Order` is your own entity implementing `IEntity<long>`.

### Cached query

Use this for read-heavy lookups. A query implements `ICacheQuery<TRequest, TResponse>` and supplies its key and lifetimes; the caching module's pipeline behavior does the lookup.

```csharp
using Squirrel.Abstractions.Caching;
using Squirrel.Abstractions.Queries;

namespace Orders.Application;

public sealed record GetOrderTotal(long OrderId) : ICacheQuery<GetOrderTotal, OrderTotalDto>
{
    public TimeSpan? AbsoluteExpirationRelativeToNow => TimeSpan.FromMinutes(10);
    public TimeSpan? AbsoluteLocalCacheExpirationRelativeToNow => TimeSpan.FromMinutes(1);
    public string Prefix => "orders";
    public string CacheKey(GetOrderTotal request) => $"{Prefix}:total:{request.OrderId}";
}

public sealed record OrderTotalDto(long OrderId, decimal Total);
```

Why this configuration: a short local lifetime and a longer distributed lifetime limit per-instance staleness while keeping the shared cache effective. Pair it with an `IInvalidateCacheRequest` on the commands that change orders. See [Query caching](/guide/modules/caching/query-caching).

### Transactional command with scheduled follow-up

Use this when a state change must be atomic and a later step should run on a schedule. `ITxCommand<T>` marks the command as transactional; `ICommandScheduler` queues an `IInternalCommand`.

```csharp
using Mediator;
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Scheduler;

namespace Orders.Application;

public sealed record PayOrder(long OrderId) : ITxCommand<long>;

public sealed record SendReceipt(long OrderId) : IInternalCommand
{
    public Guid InternalCommandId { get; } = Guid.CreateVersion7();
    public DateTime OccurredOn { get; } = DateTime.UtcNow;
    public string Type => nameof(SendReceipt);
}

public sealed class PayOrderHandler(ICommandScheduler scheduler) : ICommandHandler<PayOrder, long>
{
    public async ValueTask<long> Handle(PayOrder command, CancellationToken cancellationToken)
    {
        await scheduler.ScheduleAsync(
            new SendReceipt(command.OrderId),
            DateTimeOffset.UtcNow.AddMinutes(5),
            "Receipt for paid order"
        );
        return command.OrderId;
    }
}
```

Why this configuration: the timed overload of `ScheduleAsync` has no cancellation token, so the handler does not pass one. Only `NullCommandScheduler` ships in this repository, so scheduled commands do nothing until you register a real `ICommandScheduler`.

### Event-sourced aggregate store

Use this when state is rebuilt from events. `IAggregateStore` loads and saves aggregates; the expected version guards against concurrent writers.

```csharp
using Squirrel.Abstractions.Persistence.EventStore;

namespace Orders.Application;

public sealed class OrderService(IAggregateStore store)
{
    public async Task<AppendResult> ConfirmAsync(long orderId, CancellationToken cancellationToken)
    {
        var order = await store.GetAsync<OrderAggregate, long>(orderId, cancellationToken)
            ?? throw new InvalidOperationException($"Order {orderId} not found");

        order.Confirm();

        return await store.StoreAsync<OrderAggregate, long>(order, ExpectedStreamVersion.Any, cancellationToken);
    }
}
```

Why this configuration: `ExpectedStreamVersion.Any` skips the concurrency check; omit the argument or pass the loaded version to detect conflicting writes. `OrderAggregate` is your class implementing `IEventSourcedAggregate<long>` and must have a parameterless constructor because of the `new()` constraint.

## Next steps

- [Abstractions](/guide/modules/abstractions) explains the package, its dependencies and its quirks.
- [Core](/guide/modules/core) implements the buses, pipelines and domain base types behind these contracts.
- [Messaging](/guide/modules/core/messaging) covers envelopes, the outbox and publishers.
- [Event sourcing](/guide/modules/core/event-sourcing) covers aggregates, streams and projections.
