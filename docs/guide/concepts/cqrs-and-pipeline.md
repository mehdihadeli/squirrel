---
title: CQRS and the pipeline
description: Theory and practice of separating commands from queries in Squirrel, how requests travel through the Mediator pipeline, which behaviors to register, and how to add your own.
---

# CQRS and the pipeline

Command Query Responsibility Segregation (CQRS) means that the model you use to **change** state is separate from the model you use to **read** it. Squirrel makes the split concrete with message types (`ICommand`, `IQuery`), buses (`ICommandBus`, `IQueryBus`) and a pipeline of behaviors that wrap each handler.

## The idea

| | Command | Query |
| --- | --- | --- |
| Intent | Do something | Ask something |
| Changes state | Yes | Never |
| Returns | Nothing or an identifier or result | Data |
| Can fail for business reasons | Yes (rules, conflicts) | Rarely (not found) |
| Typical cross-cutting behavior | Validation, transaction, invalidate cache, publish events | Cache, paging, projection |
| Scales | With the write store | Independently, often from a cache or read model |

You do not need two databases to benefit. Even with one store, separate types let you attach the right behavior to the right side, keep handlers small, and optimize reads without risking writes.

## Squirrel building blocks

| Concern | Type | Page |
| --- | --- | --- |
| Command contracts | `ICommand`, `ICommand<TResponse>`, `ITxCommand` | [Commands and queries](/guide/modules/core/commands-and-queries) |
| Query contracts | `IQuery<TResponse>`, `IPageQuery<TResponse>`, `IItemQuery<TId, TResponse>`, `IStreamQuery<T>` | [Commands and queries](/guide/modules/core/commands-and-queries) |
| Buses | `ICommandBus`, `IQueryBus` | same |
| Handlers | `CommandHandler<TCommand, TResponse>`, `QueryHandler<TQuery, TResponse>` | same |
| Pipeline | Mediator `PipelineBehaviors` | same |
| Transactions | transaction behavior | [Core persistence](/guide/modules/core/persistence) |
| Validation | FluentValidation behavior | [Validation](/guide/modules/validation) |
| Query caching | cache behaviors | [Query caching](/guide/modules/caching/query-caching) |

```mermaid
flowchart LR
    EP[Endpoint] -->|SendAsync| CB[ICommandBus]
    EP -->|SendAsync| QB[IQueryBus]
    CB --> M[Mediator]
    QB --> M
    M --> PB1[Behavior 1]
    PB1 --> PB2[Behavior 2]
    PB2 --> H[Handler]
```

## The pipeline

Mediator wraps the handler with an ordered list of `IPipelineBehavior<TMessage, TResponse>` implementations. Each behavior receives the message and a `next` delegate, can run code before and after the handler, and can short-circuit (for example return a cached value).

Typical behaviors, in a sensible order from outermost to innermost:

1. **Diagnostics and logging** (Squirrel `DiagnosticsPipelineBehavior`, `LoggingBehavior`) so everything below is measured.
2. **Validation** (fail fast, no work done).
3. **Caching** for queries, **invalidation** for commands.
4. **Transaction** for commands that implement `ITxCommand`.
5. The handler.

> [!WARNING]
> Squirrel does not register any behavior for you. You list them in `AddMediator(options => options.PipelineBehaviors = [...])`. Confirm in the Mediator documentation which end of the array is the outermost wrapper before relying on ordering.

```csharp
builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors =
    [
        typeof(DiagnosticsPipelineBehavior<,>),
        typeof(LoggingBehavior<,>),
        // add validation, caching or transaction behaviors from their modules here
    ];
});
builder.AddCoreServices();
```

### Writing your own behavior

```csharp
using Mediator;

public sealed class SlowRequestBehavior<TMessage, TResponse>(ILogger<SlowRequestBehavior<TMessage, TResponse>> logger)
    : IPipelineBehavior<TMessage, TResponse>
    where TMessage : IMessage
{
    public async ValueTask<TResponse> Handle(
        TMessage message,
        MessageHandlerDelegate<TMessage, TResponse> next,
        CancellationToken cancellationToken)
    {
        var started = TimeProvider.System.GetTimestamp();
        var response = await next(message, cancellationToken);
        var elapsed = TimeProvider.System.GetElapsedTime(started);

        if (elapsed > TimeSpan.FromMilliseconds(500))
        {
            logger.LogWarning("{Message} took {Elapsed} ms", typeof(TMessage).Name, elapsed.TotalMilliseconds);
        }

        return response;
    }
}
```

Check the exact interface names against the installed Mediator version, because they are defined by that library.

## Design guidance

- **One handler per message.** If a handler grows, split the message.
- **Commands return little.** An id or a small result is enough. Do not return entities.
- **Queries return DTOs**, not aggregates. Map in the handler or project into a read model.
- **Keep business rules in the domain**, not in handlers or behaviors. See [Domain modeling](/guide/modules/core/domain-modeling).
- **Do not call a command from a query handler.**
- **Prefer cross-cutting behavior over copy-pasted code**, but keep behaviors generic and cheap.

## Usage scenarios

### 1. Minimal CQRS with one database

Commands use a repository and unit of work, queries use the same `DbContext` with `AsNoTracking()` and project to DTOs. See [Core persistence](/guide/modules/core/persistence).

### 2. Cached queries, invalidated by commands

Add the caching behaviors and mark queries as cacheable, and have commands invalidate by key or prefix. See [Query caching](/guide/modules/caching/query-caching) and [Invalidation](/guide/modules/caching/invalidation).

### 3. Event-sourced writes, projected reads

Commands append events through the aggregate store, and read projections update a query-optimized store. See [Event sourcing](/guide/concepts/event-sourcing).

### 4. Fire and forget between services

Use `IAsyncCommandBus` to send a command to another service as a message. See [Core messaging](/guide/modules/core/messaging).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `NotImplementedException` from the mediator | `AddMediator` was not called before `AddCoreServices()`, so the placeholder is used. |
| No logs or metrics for requests | Behaviors were not added to `PipelineBehaviors`. |
| Ambiguous `ICommand` type | Both `Mediator` and `Squirrel.Abstractions.Commands` are imported. |
| Handler not found | Handler lives in an assembly the Mediator generator did not scan. |

## Next steps

- [Commands and queries](/guide/modules/core/commands-and-queries)
- [Events and messaging](/guide/concepts/events-and-messaging)
- [Persistence patterns](/guide/concepts/persistence-patterns)
