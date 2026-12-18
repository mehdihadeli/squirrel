---
title: Exceptions
description: Exception hierarchy of Squirrel.Core (package Squirrel.CoreKit) with HTTP status codes, domain exceptions, business rule exceptions and ProblemDetails mapping.
---

# Exceptions

`Squirrel.Core.Exception` is a small hierarchy of exception types that carry an HTTP status code, so that a failure raised in a domain model, a handler or a pipeline behavior can be turned into a correct HTTP response without an `if` ladder in the web layer. `Squirrel.Core.Domain.Exceptions` adds value-object exceptions for invalid amounts, currencies, dates, e-mail addresses and phone numbers. Both live in the package `Squirrel.CoreKit`.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`)
- Namespaces: `Squirrel.Core.Exception`, `Squirrel.Core.Domain.Exceptions`; contracts `IBusinessRule` and `IBusinessRuleWithExceptionType<TException>` in `Squirrel.Abstractions.Domain`
- Install: `dotnet add package Squirrel.CoreKit`
- Registration: none. The exceptions are plain classes. `AddCoreServices()` does not register anything for them, and there are no options or configuration keys, so no environment variables apply.
- Key types: `CustomException`, `AppException`, `DomainException`, `BusinessRuleValidationException`, `BadRequestException`, `ValidationException`, `NotFoundException`, `ConflictException`, `IdentityException`, `UnAuthorizedException`, `ForbiddenException`, `HttpResponseException`, `ConcurrencyException<TId>`, `ApiException`

> [!NOTE]
> The [Core](/guide/modules/core) page calls the package `Squirrel.Core`. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id used in this page.

## Why a status-carrying hierarchy

A command handler that cannot find an order, a value object that rejects a negative amount and an HTTP client that receives a 502 all need the same thing from the caller's point of view: stop the current operation and report a precise reason. If every layer throws `InvalidOperationException`, the web layer has to guess the HTTP status. If every layer returns a result object, every call site has to check it.

Squirrel takes the exception route and puts the status on the exception itself. The base type `CustomException` exposes `StatusCode`. The Web module's exception handler reads it (through a mapper, see [Mapping to HTTP responses](#mapping-to-http-responses)) and writes an RFC 9457 `ProblemDetails` body. Handlers, aggregates and value objects only throw; they never reference HTTP types besides the constants used for defaults.

## Hierarchy

```mermaid
classDiagram
    class Exception
    class CustomException {
        +IEnumerable~string~ ErrorMessages
        +int StatusCode
    }
    class AppException
    class DomainException
    class BusinessRuleValidationException
    class ConcurrencyException~TId~
    class BadRequestException
    class ValidationException
    class NotFoundException
    class ConflictException
    class IdentityException
    class UnAuthorizedException
    class ForbiddenException
    class HttpResponseException
    class ApiException
    Exception <|-- CustomException
    CustomException <|-- AppException
    CustomException <|-- DomainException
    CustomException <|-- BadRequestException
    CustomException <|-- NotFoundException
    CustomException <|-- ConflictException
    CustomException <|-- IdentityException
    CustomException <|-- HttpResponseException
    CustomException <|-- ApiException
    DomainException <|-- BusinessRuleValidationException
    DomainException <|-- ConcurrencyException
    BadRequestException <|-- ValidationException
    IdentityException <|-- UnAuthorizedException
    IdentityException <|-- ForbiddenException
    AppException <|-- NotFoundAppException
    AppException <|-- ConflictAppException
    DomainException <|-- NotFoundDomainException
    DomainException <|-- ConflictDomainException
```

`NotFoundAppException`, `NotFoundDomainException`, `ConflictAppException` and `ConflictDomainException` are shown at the bottom because they exist so that the same status can be raised from the application layer and from the domain layer while staying inside the right branch of the hierarchy.

## Reference

### CustomException

`Squirrel.Core.Exception.CustomException` derives from `System.Exception` and is the root of everything else. Its constructor is `protected`, so you cannot throw it directly; derive from it or from one of the types below.

| Member | Type | Purpose |
| --- | --- | --- |
| `StatusCode` | `int` | HTTP status code. The constructor default is `500`. |
| `ErrorMessages` | `IEnumerable<string>` | Optional list of detail messages (for example field errors). Empty when none were passed. |
| `ToString()` | `string` | Returns the full type name. |

Constructor parameters: `message`, `statusCode` (default `StatusCodes.Status500InternalServerError`), `innerException`, and `params string[] errors`.

### Status-specific exceptions

| Type | Base | Status | Constructor | Typical use |
| --- | --- | --- | --- | --- |
| `BadRequestException` | `CustomException` | 400 | `(message, innerException = null, params string[] errors)` | The request is malformed or semantically invalid. |
| `ValidationException` | `BadRequestException` | 400 | `(message, innerException = null, params string[] errors)` | Argument and model validation. Thrown by the guard extensions and by the Validation module. |
| `NotFoundException` | `CustomException` | 404 | `(message, innerException = null)` | A requested item does not exist. |
| `ConflictException` | `CustomException` | 409 | `(message, innerException = null)` | The request conflicts with current state. |
| `IdentityException` | `CustomException` | 400 by default | `(message, statusCode = 400, innerException = null, params string[] errors)` | Base for authentication and authorization failures. |
| `UnAuthorizedException` | `IdentityException` | 401 | `(message, innerException = null)` | Missing, expired or invalid credentials. |
| `ForbiddenException` | `IdentityException` | 403 | `(message, innerException = null)` | Authenticated but not allowed. |
| `ApiException` | `CustomException` | 500 by default | `(message, statusCode = 500)` | General API failure with a caller-chosen status. It does not accept an inner exception or error list. |
| `HttpResponseException` | `CustomException` | caller-chosen, default 500 | `(responseContent, statusCode = 500, headers = null, inner = null)` | A downstream HTTP call failed. |

`HttpResponseException` also exposes `ResponseContent` (`string?`) and `Headers` (`IReadOnlyDictionary<string, IEnumerable<string>>?`). Its `ToString()` prepends the response body, so a log entry that prints the exception includes what the remote service said. The `Squirrel.Web` extension `HttpResponseMessage.EnsureSuccessStatusCodeWithDetailAsync()` throws it with the response body and status code, which keeps the detail that `EnsureSuccessStatusCode` drops.

### Application-layer exceptions

`AppException` (`CustomException` subtype, default status 400) is intended for failures that originate in an application service or handler rather than in the domain model.

```csharp
public class AppException(
    string message,
    int statusCode = StatusCodes.Status400BadRequest,
    System.Exception? innerException = null
) : CustomException(message, statusCode, innerException)
```

Two static helpers create instances: `AppException.BadRequest(message, innerException)` (400) and `AppException.NotFound(message, innerException)` (404). The helpers return plain `AppException` instances with that status, not `BadRequestException` or `NotFoundException`.

Dedicated subclasses cover the same ground when you want a catchable type: `NotFoundAppException` (404) and `ConflictAppException` (409).

### Domain exceptions

`DomainException` (`CustomException` subtype, default status 400) represents a violated invariant. It has two constructors:

| Constructor | Effect |
| --- | --- |
| `DomainException(string message, int statusCode = 400)` | Plain domain failure. |
| `DomainException(Type businessRuleType, string message, int statusCode = 400)` | Remembers which rule type was broken. `ToString()` then returns `FullTypeName:RuleTypeFullName`. |

Dedicated subclasses: `NotFoundDomainException` (404) and `ConflictDomainException` (409). Both offer the `(message)` and `(Type businessRuleType, message)` constructors.

`ConcurrencyException<TId>` extends `DomainException` with the message `A different version than expected was found in aggregate {id}`. Its status is the `DomainException` default of 400, not 409. No Squirrel package throws it today, so it is available for your own optimistic concurrency checks; read [Persistence patterns](/guide/concepts/persistence-patterns) for the surrounding theory.

### Business rule exceptions

An aggregate protects its invariants with rule objects. `IBusinessRule` (in `Squirrel.Abstractions.Domain`) has `Message`, `Status` and `IsBroken()`. `Aggregate<TId>.CheckRule(IBusinessRule)` and the static `RuleChecker.CheckRule(IBusinessRule)` throw `BusinessRuleValidationException` when `IsBroken()` returns `true`.

`BusinessRuleValidationException` exposes:

| Member | Type | Value |
| --- | --- | --- |
| `BrokenRule` | `IBusinessRule` | The rule instance that failed. |
| `Details` | `string` | The rule's `Message`. |
| `ToString()` | `string` | `RuleTypeFullName: message`. |

> [!WARNING]
> `BusinessRuleValidationException` passes only the message to its base class, so its `StatusCode` is always 400. The rule's own `Status` property is ignored. The event-sourced aggregate takes the other route: `EventSourcedAggregate.CheckRule(IBusinessRule)` throws `new DomainException(rule.GetType(), rule.Message, rule.Status)`, which does honor `Status`. If a rule must produce a specific status such as 409, use `IBusinessRuleWithExceptionType<TException>` instead.

`IBusinessRuleWithExceptionType<out TException>` lets a rule bring its own exception, including its own status:

```csharp
public interface IBusinessRuleWithExceptionType<out TException>
    where TException : Exception
{
    TException Exception { get; }
    bool IsBroken();
}
```

`Aggregate<TId>.CheckRule<T>` and `EventSourcedAggregate.CheckRule<T>` require `T : DomainException`. `RuleChecker.CheckRule<TException>` accepts any `Exception`. All three throw the rule's `Exception` instance when the rule is broken.

### Value-object exceptions

`Squirrel.Core.Domain.Exceptions` contains five `BadRequestException` subclasses. Each stores the rejected value and builds a message of the form `Email: 'x' is invalid.`

| Type | Property | Thrown by |
| --- | --- | --- |
| `InvalidAmountException` | `Amount` (`decimal`) | `Amount.Of(value)` when the value is greater than 1,000,000. Zero or negative values fail earlier with a `ValidationException` from `NotBeNegativeOrZero()`. |
| `InvalidCurrencyException` | `Currency` (`string`) | Not thrown by any Squirrel type; available for your own value objects. |
| `InvalidDateException` | `Date` (`DateTime`) | Not thrown by any Squirrel type. |
| `InvalidEmailException` | `Email` (`string`) | Not thrown by any Squirrel type. |
| `InvalidPhoneNumberException` | `PhoneNumber` (`string`) | Not thrown by any Squirrel type. |

The Core guard extensions (`Squirrel.Core.Extensions.ValidationExtensions`) throw `ValidationException` for null, empty, negative, e-mail, phone number, mobile number and currency checks, not the `Invalid*` types.

> [!NOTE]
> `Squirrel.Core.Exception.ValidationException` has the same simple name as `FluentValidation.ValidationException`. In a file that imports both namespaces, qualify one of them or add an alias, as `Squirrel.Validation` does: `using ValidationException = Squirrel.Core.Exception.ValidationException;`.

## Mapping to HTTP responses

When your service uses the Web module's `AddCustomProblemDetails(...)`, the exception handler asks every registered `IProblemDetailMapper` for a status code and builds a `ProblemDetails` body with these fields:

| Field | Source |
| --- | --- |
| `status` | Result of `IProblemDetailMapper.GetMappedStatusCodes(exception)` |
| `detail` | `exception.Message` |
| `title` | `exception.GetType().Name` |
| `instance` | `METHOD /path` of the request |
| `traceId` (extension) | `Activity.Current.Id`, or the ASP.NET Core trace identifier |
| `stackTrace` (extension) | `exception.StackTrace`, only in the Development environment |

`DefaultProblemDetailMapper` is used only when no custom `IProblemDetailMapper` is registered. It evaluates a `switch` in this order and returns the first match:

| Order | Exception type | Status |
| --- | --- | --- |
| 1 | `ConflictException` | its `StatusCode` (409) |
| 2 | `ValidationException` | its `StatusCode` (400) |
| 3 | `BadRequestException` | its `StatusCode` (400) |
| 4 | `NotFoundException` | its `StatusCode` (404) |
| 5 | `HttpResponseException` | its `StatusCode` |
| 6 | `HttpRequestException` | the response's status code |
| 7 | `DbUpdateConcurrencyException` | 409 |
| 8 | `DbUpdateException` | 500 |
| 9 | `BadHttpRequestException` | 400 |
| 10 | `ArgumentOutOfRangeException` | 400 |
| 11 | `OperationCanceledException` | 499 |
| 12 | `AppException` | its `StatusCode` |
| 13 | `DomainException` | its `StatusCode` |
| 14 | `ArgumentException` | 400 |
| 15 | anything else | 500 |

```mermaid
flowchart LR
    A["Handler or aggregate throws"] --> B["Exception handler"]
    B --> C["IProblemDetailMapper"]
    C --> D["Status code"]
    B --> E["ProblemDetails body"]
    D --> E
    E --> F["HTTP response"]
```

> [!IMPORTANT]
> `IdentityException`, `UnAuthorizedException`, `ForbiddenException`, `ApiException` and a bare `CustomException` subclass are not in the default mapper's `switch`. They are neither `AppException` nor `DomainException`, so the default mapper returns 500 for them even though their `StatusCode` is 401 or 403. Add a custom mapper if you throw them from handlers or filters that run inside the ASP.NET Core pipeline. The JWT events in `Squirrel.Security` throw them from authentication callbacks; check how your host turns those into responses before relying on the status code.

When several mappers are registered, the handler takes the status returned by the first one in the container's enumeration order; the later mappers and the default mapper are not consulted. A custom mapper therefore has to cover every exception type you care about. Mappers are discovered by the assembly scan that `AddCustomProblemDetails` performs and are registered as singletons.

## Usage scenarios

None of these scenarios needs configuration: the exceptions have no options, so there are no `appsettings.json` keys and no `__` environment variables. The code shows how different parts of a service choose different exceptions.

### Guarding an aggregate with business rules

Use this when invariants belong inside an aggregate and a violation is a client error (400).

```csharp
using Squirrel.Abstractions.Domain;
using Squirrel.Core.Domain;

namespace Orders.Domain;

public class OrderMustContainItems(int itemCount) : IBusinessRule
{
    public string Message => "An order must contain at least one item.";
    public int Status => 400;
    public bool IsBroken() => itemCount == 0;
}

public class Order : Aggregate<Guid>
{
    public void Submit(int itemCount)
    {
        CheckRule(new OrderMustContainItems(itemCount));
        // state change continues here
    }
}
```

Why this configuration: `CheckRule` throws `BusinessRuleValidationException` with status 400. The default mapper maps it through `DomainException`. Use it when 400 is the right answer for every rule and the rule's `Status` does not matter.

### A rule that must answer 409

Use a typed rule when the status has to differ, for example when a duplicate order number is a conflict.

```csharp
using Squirrel.Abstractions.Domain;
using Squirrel.Core.Exception;

namespace Orders.Domain;

public class OrderNumberMustBeUnique(bool exists, string number)
    : IBusinessRuleWithExceptionType<ConflictDomainException>
{
    public ConflictDomainException Exception { get; } =
        new(typeof(OrderNumberMustBeUnique), $"Order '{number}' already exists.");

    public bool IsBroken() => exists;
}

// Inside an aggregate or a domain service:
// CheckRule(new OrderNumberMustBeUnique(exists, number));
```

Why this configuration: the rule owns its exception, so the status (409) and the broken rule type travel together. `ConflictDomainException` is a `DomainException`, which the default mapper handles at step 13. The title and `ToString()` identify the rule type.

### Not found in a query handler

Use `NotFoundException` when a read model or repository lookup returns nothing.

```csharp
using Mediator;
using Squirrel.Abstractions.Queries;
using Squirrel.Core.Exception;

namespace Orders.Queries;

public record GetOrder(Guid Id) : IQuery<OrderDto>;

public class GetOrderHandler(OrdersDbContext db) : IQueryHandler<GetOrder, OrderDto>
{
    public async ValueTask<OrderDto> Handle(GetOrder query, CancellationToken ct)
    {
        var order = await db.Orders.FindAsync([query.Id], ct);

        return order is null
            ? throw new NotFoundException($"Order '{query.Id}' was not found.")
            : new OrderDto(order.Id, order.Total);
    }
}
```

Why this configuration: `NotFoundException` is a direct subclass of `CustomException`, matched at step 4 of the default mapper, so the response is a 404 ProblemDetails. Prefer `AppException.NotFound(...)` only when you do not need a dedicated type to catch. `EfRepositoryBase.DeleteByIdAsync` throws `NotFoundException` the same way.

### Wrapping a downstream HTTP failure

Use `HttpResponseException` when your service calls another service and wants to relay its status and body.

```csharp
using Squirrel.Web.Extensions;

namespace Orders.Clients;

public class InventoryClient(HttpClient http)
{
    public async Task ReserveAsync(Guid productId, int quantity, CancellationToken ct)
    {
        using var response = await http.PostAsJsonAsync(
            $"/inventory/{productId}/reserve",
            new { quantity },
            ct
        );

        await response.EnsureSuccessStatusCodeWithDetailAsync();
    }
}
```

Why this configuration: a non-success response becomes `HttpResponseException` with the remote status and body, which the default mapper returns as-is (step 5). The trade-off is that you forward the remote status code to your own caller; if that is not desired, catch the exception and throw `AppException` or `ConflictException` with your own status.

### Mapping identity exceptions with a custom mapper

Use a custom `IProblemDetailMapper` when you throw `UnAuthorizedException` or `ForbiddenException` from handlers or filters and need 401 or 403 instead of 500.

```csharp
using Squirrel.Abstractions.Web.Problem;
using Squirrel.Core.Exception;

namespace Orders.Api;

public sealed class ServiceProblemDetailMapper : IProblemDetailMapper
{
    public int GetMappedStatusCodes(Exception? exception) =>
        exception switch
        {
            CustomException custom => custom.StatusCode,
            ArgumentException => StatusCodes.Status400BadRequest,
            OperationCanceledException => StatusCodes.Status499ClientClosedRequest,
            _ => StatusCodes.Status500InternalServerError,
        };
}
```

Why this configuration: every `CustomException` already carries the right status, so one line covers the whole hierarchy including identity, API and HTTP exceptions. Because a registered mapper replaces the default one, the mapper above also repeats the framework exception cases you still want. It does not translate `DbUpdateConcurrencyException`; add that case if you rely on it.

## Testing

Assert on the type and on `StatusCode`:

```csharp
[Fact]
public void Should_ThrowBusinessRuleValidation_When_OrderHasNoItems()
{
    var order = new Order();

    var ex = Should.Throw<BusinessRuleValidationException>(() => order.Submit(0));

    ex.StatusCode.ShouldBe(400);
    ex.BrokenRule.ShouldBeOfType<OrderMustContainItems>();
}
```

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `UnAuthorizedException` or `ForbiddenException` returns 500 | The default mapper has no case for `IdentityException`. Register a custom `IProblemDetailMapper` (see the last scenario). |
| A rule's `Status` of 409 produces 400 | `BusinessRuleValidationException` ignores `IBusinessRule.Status`. Use `IBusinessRuleWithExceptionType<TException>` with a 409 exception. |
| Compiler reports an ambiguous `ValidationException` | Both `FluentValidation` and `Squirrel.Core.Exception` are imported. Add a `using ValidationException = ...` alias. |
| `new CustomException(...)` does not compile | The constructor is `protected`. Throw a concrete subclass or derive your own. |
| ProblemDetails `title` shows the short type name | The handler uses `GetType().Name`. The `ToString()` override documents a different intent in a code comment but is not used for the title. |

## Next steps

- [Domain modeling](/guide/modules/core/domain-modeling): aggregates, value objects and rule checks that throw these exceptions.
- [Commands and queries](/guide/modules/core/commands-and-queries): where handlers raise them.
- [Validation](/guide/modules/validation): how request validation raises `ValidationException`.
- [Web](/guide/modules/web): problem details registration and the exception handler.
