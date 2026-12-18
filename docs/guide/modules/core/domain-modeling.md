---
title: Domain modeling
description: Entity, aggregate, value object, enumeration and business rule building blocks in Squirrel.Core (package Squirrel.CoreKit).
---

# Domain modeling

The `Squirrel.Core.Domain` namespace in `Squirrel.Core` provides the base classes for a tactical domain-driven design model: entities, aggregates that collect domain events, auditable variants, value objects, enumeration classes, and helpers for checking business rules. The contracts they implement (`IEntity<TId>`, `IAggregate<TId>`, `IBusinessRule`, `Identity<TId>`) live in `Squirrel.Abstractions.Domain`.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`, depends on `Squirrel.Abstractions`)
- Namespaces: `Squirrel.Core.Domain`, `Squirrel.Core.Domain.ValueObjects`, `Squirrel.Core.Domain.Exceptions`, `Squirrel.Abstractions.Domain`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: none. These are plain base classes. Nothing is registered in DI and there are no options or configuration keys.
- Key types: `Entity<TId>`, `Aggregate<TId>`, `AuditAggregate<TId>`, `AuditableEntity<TId>`, `ValueObject`, `Enumeration`, `EnumerationRecord<T>`, `RuleChecker`, `AggregateFactory<T>`

> [!NOTE]
> The existing [Core](/guide/modules/core) page refers to the package as `Squirrel.Core`. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id used above.

## Why these building blocks exist

A domain model is only useful if its invariants cannot be bypassed. The types in this namespace give each concept a fixed shape:

- An **entity** has an identity that stays the same while its state changes.
- An **aggregate** is an entity that guards a consistency boundary. Every state change goes through its methods, which check rules and record what happened as domain events.
- A **value object** has no identity. Two instances with the same values are equal and it is validated at creation.
- An **enumeration** is a closed set of named values that can carry behavior, which a plain `enum` cannot.
- A **business rule** is a named, testable condition that must hold before a state change is allowed.

The aggregate collects domain events in memory. The persistence layer later dequeues them and publishes them, so handlers run in the same unit of work. See [Events](/guide/modules/core/events) and [Persistence patterns](/guide/concepts/persistence-patterns).

## Type hierarchy

```mermaid
classDiagram
    class IEntity
    class IAggregateBase
    class IAuditableEntity
    class Entity
    class Aggregate
    class AuditAggregate
    class AuditableEntity
    IEntity <|.. Entity
    IAggregateBase <|.. Aggregate
    Entity <|-- Aggregate
    Entity <|-- AuditableEntity
    Aggregate <|-- AuditAggregate
    IAuditableEntity <|.. AuditAggregate
    IAuditableEntity <|.. AuditableEntity
```

Every base type comes in three forms:

| Form | Example | Id property type | Use when |
| --- | --- | --- | --- |
| Generic by id | `Aggregate<TId>` | `TId` | You choose the id type directly, for example `Guid` or `long`. |
| Generic by identity | `Aggregate<TIdentity, TId>` where `TIdentity : Identity<TId>` | `TIdentity` | You want a strongly typed id such as `OrderId`. |
| Non-generic | `Aggregate` | `AggregateId` (wraps `long`) | You accept the built-in `long` id wrapper. |

In the two-parameter form the first type parameter is the type of `Id`; the second is only the underlying value type that constrains it. The constraint is `TIdentity : Identity<TId>`.

## Entity

`Entity<TId>` implements `IEntity<TId>` and exposes three init-only properties:

| Member | Type | Purpose |
| --- | --- | --- |
| `Id` | `TId` | The identity. |
| `Created` | `DateTime` | Creation time. |
| `CreatedBy` | `int?` | Id of the creating user. |

`Entity<TIdentity, TId>` is the strongly typed form and `Entity` is `Entity<EntityId, long>` with `IEntity`. `EntityId` and `EntityId<T>` come from `Squirrel.Abstractions.Domain`; `EntityId.Of(long)` creates one.

`Created` and `CreatedBy` are not set by your code. With the EF Core Postgres module the `AuditInterceptor` fills them when the entity is added (see [Audit fields](#audit-fields)).

## Aggregate

`Aggregate<TId>` extends `Entity<TId>` and implements `IAggregate<TId>`. It keeps a private `ConcurrentQueue<IDomainEvent>` of events that have happened but have not yet been handed to the persistence layer.

| Member | Behavior |
| --- | --- |
| `AddDomainEvents(IDomainEvent)` | Adds one event. Ignored when an event with the same `EventId` is already queued. Calls `domainEvent.WithAggregate(Id, count)`, where `count` is the number of events already in the queue. |
| `HasUncommittedDomainEvents()` | `true` when the queue is not empty. |
| `GetUncommittedDomainEvents()` | Returns an immutable snapshot of the queue without clearing it. |
| `DequeueUncommittedDomainEvents()` | Returns a copy of the queued events and clears the queue. |
| `ClearDomainEvents()` | Clears the queue. |
| `CheckRule(IBusinessRule)` | Throws `BusinessRuleValidationException` when the rule is broken. |
| `CheckRule<T>(IBusinessRuleWithExceptionType<T>)` | Throws the exception exposed by the rule when it is broken. `T` must derive from `DomainException`. |

The method that adds one event is named `AddDomainEvents` (plural).

### The event lifecycle

```mermaid
flowchart LR
    A["Aggregate method"] --> B["CheckRule"]
    B --> C["Change state"]
    C --> D["AddDomainEvents"]
    D --> E["Save changes"]
    E --> F["Dequeue events"]
    F --> G["Publish to handlers"]
```

1. A command handler loads the aggregate and calls one of its methods.
2. The method checks business rules first and throws before any state changes.
3. The method changes state and calls `AddDomainEvents`.
4. When changes are saved, the unit of work reads `DequeueUncommittedDomainEvents()` through `IDomainEventsAccessor`. `EfDbContextBase` collects the events from all tracked `IAggregateBase` entities.
5. The events are published to domain event handlers.

Events carry the aggregate id and a sequence number. In `DomainEvent` (namespace `Squirrel.Core.Events.Internal`) these are `AggregateId` and `AggregateSequenceNumber`, set by `WithAggregate`.

> [!WARNING]
> The sequence number comes from the current queue length, not from a stored version. After `DequeueUncommittedDomainEvents()` the next event is numbered `0` again. For an ordered, versioned stream use an event-sourced aggregate instead; see [Event sourcing](/guide/modules/core/event-sourcing).

### A minimal aggregate

```csharp
using Squirrel.Abstractions.Domain;
using Squirrel.Core.Domain;
using Squirrel.Core.Events.Internal;

namespace Orders.Domain;

public sealed record OrderPlaced(Guid OrderId, int LineCount) : DomainEvent;

public sealed class OrderMustHaveLinesRule(int lineCount) : IBusinessRule
{
    public string Message => "An order must contain at least one line.";
    public int Status => 400;
    public bool IsBroken() => lineCount == 0;
}

public class Order : Aggregate<Guid>
{
    private readonly List<string> _lines = [];

    // EF Core uses this constructor.
    private Order() { }

    public IReadOnlyList<string> Lines => _lines;
    public bool IsPlaced { get; private set; }

    public static Order Create(Guid id) => new() { Id = id };

    public void AddLine(string sku) => _lines.Add(sku);

    public void Place()
    {
        CheckRule(new OrderMustHaveLinesRule(_lines.Count));

        IsPlaced = true;
        AddDomainEvents(new OrderPlaced(Id, _lines.Count));
    }
}
```

`Id` is `init`-only, so it is assigned in an object initializer inside a factory method. Keep setters private so that only methods on the aggregate can change state.

## Auditable entities and aggregates

| Type | Base | Extra members | Setter |
| --- | --- | --- | --- |
| `AuditableEntity<TId>` | `Entity<TId>` | `LastModified` (`DateTime?`), `LastModifiedBy` (`int?`) | `init` |
| `AuditAggregate<TId>` | `Aggregate<TId>` | `LastModified`, `LastModifiedBy` | `protected set` |

Both implement `IAuditableEntity<TId>`, which combines `IHaveAudit` (`LastModified`, `LastModifiedBy`) with `IHaveCreator` (`Created`, `CreatedBy`). The strongly typed forms are `AuditableEntity<TIdentity, TId>` and `AuditAggregate<TIdentity, TId>`. The non-generic forms use `Identity<long>` as the id type: `AuditableEntity` and `AuditAggregate`.

> [!NOTE]
> `AuditableEntity<TId>` and the non-generic `AuditableEntity` are declared as concrete classes, while the other base types are `abstract`. You can instantiate them directly, which is rarely what you want.

### Audit fields

The audit values are filled by `Squirrel.Core.Persistence.EfCore.Interceptors.AuditInterceptor`, an EF Core `SaveChangesInterceptor`. The EF Core Postgres module registers it as an `ISaveChangesInterceptor`. The interceptor does not run if your service does not use that module or registers its own `DbContext` options.

| Entity state at save | Fields written |
| --- | --- |
| Added, implements `IHaveAudit` | `Created`, `CreatedBy` |
| Modified, implements `IHaveAudit` | `LastModified`, `LastModifiedBy` |
| Added, implements only `IHaveCreator` | `Created`, `CreatedBy` |

> [!WARNING]
> The interceptor writes `DateTime.Now` (local time) and a hard-coded user id of `1`. The current user lookup is marked as a TODO in the source. Do not rely on `CreatedBy` or `LastModifiedBy` for real user attribution until you replace the interceptor with your own.

## Value objects

Squirrel offers two styles of value object.

1. `ValueObject` is an abstract base class. You supply the equality components.
2. The `Squirrel.Core.Domain.ValueObjects` types are C# `record` types with a static `Of(...)` factory that validates input. They do not derive from `ValueObject`; record value equality gives them structural equality.

### The ValueObject base class

`ValueObject` implements `IEquatable<ValueObject>` and the `==` and `!=` operators. You implement one method:

```csharp
protected abstract IEnumerable<object> GetEqualityComponents();
```

Two instances are equal when they have the same runtime type and their components are equal in the same order. Null components are handled.

```csharp
using Squirrel.Core.Domain;

namespace Orders.Domain;

public sealed class DateRange : ValueObject
{
    public DateRange(DateOnly start, DateOnly end)
    {
        if (end < start)
            throw new ArgumentException("End must not be before start.", nameof(end));

        Start = start;
        End = end;
    }

    public DateOnly Start { get; }
    public DateOnly End { get; }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return Start;
        yield return End;
    }
}
```

> [!CAUTION]
> `GetHashCode()` combines component hash codes with XOR, so it is order-insensitive, and it uses `Aggregate` without a seed. A value object that returns no components throws `InvalidOperationException` from `GetHashCode()`. Always return at least one component.

### Built-in value objects

The factory validates and throws; there is no result type. Every type exposes `Value` (or named properties), an implicit conversion where noted, and a `Deconstruct` method.

| Type | Factory | Validation | Failure |
| --- | --- | --- | --- |
| `Email` | `Of(string)` | FluentValidation: `EmailAddress`, not null, not empty | `FluentValidation.ValidationException` |
| `PhoneNumber` | `Of(string)` | Not null; regex such as `+10----------` or `(+10)----------` | `Squirrel.Core.Exception.ValidationException` |
| `MobileNumber` | `Of(string)` | Not null; regex for 10 digits with optional `+` or `00` country code | `ValidationException` |
| `Currency` | `Of(string)` | Not blank; must be `USD` or `EUR` (case-insensitive) | `ValidationException` |
| `Amount` | `Of(decimal)` | Greater than zero and at most `1000000` | `ValidationException` for zero or negative, `InvalidAmountException` above the limit |
| `Money` | `Of(decimal, string)` | Value greater than zero, currency not blank and `USD` or `EUR` | `ValidationException` |
| `BirthDate` | `Of(DateTime)` | Not default; between 15 and 115 years before `DateTime.Now` | `DomainException` |
| `Address` | `Of(country, city, detail, PostalCode)` | None of the strings blank, postal code not null | `ValidationException` |
| `PostalCode` | `Of(string)` | Not blank | `ValidationException` |

Notes on specific types:

- `Amount` supports `>`, `<`, `>=`, `<=`, `+` and `-`, and converts implicitly to `decimal`. The `+` and `-` operators create the result directly without validation, so `a - b` can be zero or negative.
- `Money` supports `int * Money` (the result is validated again). It stores the currency string exactly as given.
- `Currency` and `Money` validate case-insensitively but store the original casing, because the normalized value is discarded.
- `Email`, `PhoneNumber`, `MobileNumber` and `Currency` convert implicitly to `string` and return an empty string for null.
- `Address.Empty` returns a new instance whose string properties and `PostalCode` are unset (null).

> [!WARNING]
> `Amount.Zero` is defined as `Of(0)`. Because zero is rejected, reading `Amount.Zero` throws `ValidationException`. Do not use it.

### Base records for single-value objects

These records validate in their constructor. Derive a record from them to get a validated wrapper.

| Type | Value type | Constructor | Rule |
| --- | --- | --- | --- |
| `NotEmptyGuid` | `Guid` | `protected` | Not `Guid.Empty` |
| `NotEmptyOrNull` | `string` | `protected` | Not null or empty |
| `NotNegativeOrZero` | `int` | `public` | Greater than zero |
| `NotNull<T>` | `T` | `protected` | Not null |

```csharp
using Squirrel.Core.Domain.ValueObjects;

namespace Orders.Domain;

public sealed record Sku : NotEmptyOrNull
{
    public Sku(string value) : base(value) { }
}

public sealed record CustomerId : NotEmptyGuid
{
    public CustomerId(Guid value) : base(value) { }
}
```

### Validation helpers

The value objects use the extension methods in `Squirrel.Core.Extensions.ValidationExtensions`: `NotBeNull`, `NotBeEmpty`, `NotBeEmptyOrNull`, `NotBeNullOrWhiteSpace`, `NotBeNegativeOrZero`, `NotBeInvalidEmail`, `NotBeInvalidPhoneNumber`, `NotBeInvalidMobileNumber`, `NotBeInvalidCurrency`. Each uses `[CallerArgumentExpression]` so the exception message contains the expression text, for example `sku cannot be null or white space.` You can call them from your own factories.

### Domain exceptions for value objects

`Squirrel.Core.Domain.Exceptions` defines `InvalidAmountException`, `InvalidCurrencyException`, `InvalidDateException`, `InvalidEmailException` and `InvalidPhoneNumberException`. All derive from `BadRequestException` (HTTP 400). Of these, only `InvalidAmountException` is thrown by a built-in value object; the others are available for your own types. See [Exceptions](/guide/modules/core/exceptions).

## Strongly typed identities

`Identity<TId>` is an abstract record with an init-only `Value`. Derive from it to make ids that cannot be mixed up.

```csharp
using Squirrel.Abstractions.Domain;
using Squirrel.Core.Domain;

namespace Orders.Domain;

public sealed record OrderId : Identity<Guid>
{
    public static OrderId New() => new() { Value = Guid.NewGuid() };
}

public class Order : Aggregate<OrderId, Guid>
{
    private Order() { }

    public static Order Create() => new() { Id = OrderId.New() };
}
```

`OrderId` converts implicitly to `Guid`. `AggregateId` and `EntityId` are ready-made identities over `long` with `CreateAggregateId(long)` and `Of(long)` factories.

> [!NOTE]
> `Identity<TId>.ToString()` and `IdAsString()` return the type name (`GetType().Name`), not the value. Use `.Value` when you need the raw value, for example in log messages.

## Enumeration classes

Use an enumeration class when a set of values needs a name, a numeric id and possibly behavior.

### Enumeration

`Enumeration` is an abstract class with `Id` (`int`) and `Name`. Declare the values as `public static readonly` fields on the derived class.

```csharp
using Squirrel.Core.Domain;

namespace Orders.Domain;

public sealed class PaymentMethod : Enumeration
{
    public static readonly PaymentMethod Card = new(1, "Card");
    public static readonly PaymentMethod Transfer = new(2, "Transfer");

    private PaymentMethod(int id, string name) : base(id, name) { }
}

var all = Enumeration.GetAll<PaymentMethod>();
var card = Enumeration.FromValue<PaymentMethod>(1);
var transfer = Enumeration.FromDisplayName<PaymentMethod>("Transfer");
```

| Member | Behavior |
| --- | --- |
| `GetAll<T>()` | Reflects over public static fields declared directly on `T`. |
| `FromValue<T>(int)` | Returns the item with that `Id`, otherwise throws `InvalidOperationException`. |
| `FromDisplayName<T>(string)` | Returns the item with that `Name`, otherwise throws `InvalidOperationException`. |
| `AbsoluteDifference(a, b)` | Absolute difference of the two ids. |
| `CompareTo(object)` | Compares by `Id`. |

Equality compares the runtime type and `Id`. `GetAll<T>()` casts every declared public static field to `T`, so a public static field of another type on the same class causes an `InvalidCastException`.

### EnumerationRecord

`EnumerationRecord<T>` is the record-based alternative. It has `Value` and `DisplayName`, caches the items in lazily built dictionaries, and offers static `GetAll()`, `FromValue(int)`, `FromDisplayName(string)` and `AbsoluteDifference`. It implements `IComparable<T>`.

```csharp
using Squirrel.Core.Domain;

namespace Orders.Domain;

public sealed record OrderStatus : EnumerationRecord<OrderStatus>
{
    public static readonly OrderStatus Pending = new(1, "Pending");
    public static readonly OrderStatus Shipped = new(2, "Shipped");

    private OrderStatus(int value, string displayName) : base(value, displayName) { }

    public bool CanCancel => this == Pending;
}

var status = OrderStatus.FromValue(2);
```

Differences from `Enumeration`:

- The lookup methods are static members of the record, so you call `OrderStatus.FromValue(2)`.
- Only static fields whose type is exactly `T` are included.
- Duplicate `Value` numbers throw when the items are first loaded. Duplicate `DisplayName` values throw a `System.Exception` when the name index is first built.

## Business rules

A rule is a small class that implements one of two interfaces.

| Interface | Members | Thrown when broken |
| --- | --- | --- |
| `IBusinessRule` | `Message`, `Status`, `IsBroken()` | `BusinessRuleValidationException` |
| `IBusinessRuleWithExceptionType<TException>` | `Exception`, `IsBroken()` | The instance returned by `Exception` |

`BusinessRuleValidationException` derives from `DomainException` and exposes `BrokenRule` and `Details` (the rule message). It reports HTTP 400.

> [!NOTE]
> `IBusinessRule.Status` is not used by `BusinessRuleValidationException`; the exception always carries the default 400 status code. Use `IBusinessRuleWithExceptionType<TException>` with a `ConflictDomainException` or `NotFoundDomainException` when you need 409 or 404.

### Where to check rules

`Aggregate<TId>` has `CheckRule` instance methods (shown above). `RuleChecker` offers the same logic as static methods for code outside an aggregate, such as a domain service:

```csharp
RuleChecker.CheckRule(new OrderMustHaveLinesRule(lines.Count));
```

| Method | Constraint | Behavior |
| --- | --- | --- |
| `RuleChecker.CheckRule(IBusinessRule)` | none | Throws `BusinessRuleValidationException`. |
| `RuleChecker.CheckRule<TException>(IBusinessRuleWithExceptionType<TException>)` | `TException : System.Exception` | Throws the rule's exception. |
| `Aggregate.CheckRule<T>(IBusinessRuleWithExceptionType<T>)` | `T : DomainException` | Throws the rule's exception. |

The generic constraint is wider on `RuleChecker` than on `Aggregate`.

### A rule with a specific exception

```csharp
using Squirrel.Abstractions.Domain;
using Squirrel.Core.Exception;

namespace Orders.Domain;

public sealed class CreditLimitRule(decimal orderTotal, decimal limit)
    : IBusinessRuleWithExceptionType<ConflictDomainException>
{
    public ConflictDomainException Exception =>
        new(typeof(CreditLimitRule), $"Order total {orderTotal} exceeds the limit {limit}.");

    public bool IsBroken() => orderTotal > limit;
}
```

## AggregateFactory

`AggregateFactory<T>` creates an aggregate through a compiled expression for its public parameterless constructor. The expression is compiled once per `T` and reused.

```csharp
var aggregate = AggregateFactory<ShoppingCart>.CreateAggregate();
```

If `T` has no public parameterless constructor, the compile step is skipped and `CreateAggregate()` throws a `System.Exception` with the message `Aggregate <name> does not have a parameterless constructor`. The event store's `AggregateStore.GetAsync` uses it to build the empty state before folding events, which is why event-sourced aggregates must satisfy `new()`.

> [!TIP]
> EF Core aggregates usually keep a private constructor, so they cannot be created by `AggregateFactory<T>`. That is expected; the factory is for event-sourced aggregates.

## Mapping to EF Core

The built-in value objects are written for EF Core owned types and complex types. They have a private parameterless constructor (or a private constructor taking the value) and `private set` properties, so EF can materialize them without opening them to callers. Follow the same shape in your own types: validate in a static factory, not in the constructor EF uses.

## Testing

Domain types have no dependencies, so unit tests need no host or container.

```csharp
using Shouldly;

namespace Orders.Tests;

public class OrderTests
{
    [Fact]
    public void Should_RaiseOrderPlaced_When_OrderHasLines()
    {
        var order = Order.Create(Guid.NewGuid());
        order.AddLine("SKU-1");

        order.Place();

        order.GetUncommittedDomainEvents().Count.ShouldBe(1);
    }

    [Fact]
    public void Should_Throw_When_PlacingEmptyOrder()
    {
        var order = Order.Create(Guid.NewGuid());

        Should.Throw<BusinessRuleValidationException>(() => order.Place());
    }
}
```

## Usage scenarios

This module has no options, so the scenarios differ in which base types you combine. Each uses only members described above.

### Simple CRUD entity with a long id

Use this for reference data that has no behavior and no domain events, such as a product category. The non-generic `Entity` gives you an `EntityId` over `long`.

```csharp
using Squirrel.Core.Domain;

namespace Catalog.Domain;

public class Category : Entity
{
    public string Name { get; set; } = default!;
}
```

Why this configuration: the lightest option. There is no event queue and no audit fields beyond `Created` and `CreatedBy`. Switch to an aggregate as soon as the type needs rules or events.

### Aggregate with a Guid id and domain events

Use this for the main write model, for example the `Order` shown above. `Aggregate<Guid>` raises `OrderPlaced`, and the unit of work publishes it after save.

Why this configuration: client-generated `Guid` ids work with the in-memory event queue and need no database round trip. The cost is the usual `Guid` index size.

### Strongly typed id with audit fields

Use this when ids must not be mixed up and you need to know when a row changed. Combine `Identity<Guid>` with `AuditAggregate<TIdentity, TId>`.

```csharp
using Squirrel.Abstractions.Domain;
using Squirrel.Core.Domain;

namespace Customers.Domain;

public sealed record CustomerId : Identity<Guid>
{
    public static CustomerId New() => new() { Value = Guid.NewGuid() };
}

public class Customer : AuditAggregate<CustomerId, Guid>
{
    private Customer() { }

    public string Name { get; private set; } = default!;

    public static Customer Create(string name) => new() { Id = CustomerId.New(), Name = name };
}
```

Why this configuration: `LastModified` and `LastModifiedBy` are written by `AuditInterceptor` on update. Review the user-id caveat in [Audit fields](#audit-fields) before using these values for compliance.

### Closed set of statuses with behavior

Use `EnumerationRecord<T>` when a status drives logic, such as `OrderStatus.CanCancel` above. Use `Enumeration` if you prefer a class with reference equality semantics defined by type and `Id`.

Why this configuration: records give you value equality and static lookups, and invalid values are rejected through `FromValue` instead of silently casting an `int`.

### Business rule that maps to a 409 response

Use `IBusinessRuleWithExceptionType<ConflictDomainException>` (the `CreditLimitRule` above) when a broken rule should surface as a conflict rather than a bad request, and call it with `CheckRule(new CreditLimitRule(total, limit))` inside the aggregate.

Why this configuration: the rule decides its own exception type and status. A plain `IBusinessRule` always reports 400, whatever its `Status` property says.

## Next steps

- [Events](/guide/modules/core/events) shows how queued domain events are published.
- [Persistence](/guide/modules/core/persistence) covers the unit of work, interceptors and repositories.
- [Event sourcing](/guide/modules/core/event-sourcing) covers aggregates that rebuild state from events.
- [Exceptions](/guide/modules/core/exceptions) lists `DomainException` and its HTTP status mapping.
