---
title: Validation
description: FluentValidation integration for Squirrel. Assembly scanning, Mediator pipeline behaviors that validate commands and queries, and the structured 400 error format.
---

# Validation

`Squirrel.Validation` connects [FluentValidation](https://docs.fluentvalidation.net) to the Squirrel request pipeline. It scans an assembly for validators, provides Mediator pipeline behaviors that run the matching validator before a handler executes, and turns a failed validation into a `ValidationException`, which the web layer maps to HTTP 400.

## At a glance

- **Package:** `Squirrel.Validation`
- **Namespaces:** `Squirrel.Validation`, `Squirrel.Validation.Extensions`
- **Install:** `dotnet add package Squirrel.Validation`
- **Registration:** `services.AddCustomValidators(assembly)`, plus the behaviors in `AddMediator`
- **Key types:** `RequestValidationBehavior<TRequest, TResponse>`, `StreamRequestValidationBehavior<TRequest, TResponse>`, `ValidatorExtension` (`HandleValidationAsync`, `HandleValidation`), `ValidationResultModel<TRequest>`, `ValidationError`
- **Depends on:** `Squirrel.Core` (for `ValidationException`), FluentValidation, Scrutor, Mediator

## How it works

Validation happens in the Mediator pipeline, before the handler. Every request is checked against the `IValidator<TRequest>` that is registered for its type. If no validator exists, the request passes through untouched.

```mermaid
sequenceDiagram
    participant C as Caller (endpoint)
    participant B as RequestValidationBehavior
    participant V as IValidator of TRequest
    participant H as Handler
    participant W as Exception handler (Squirrel.Web)

    C->>B: Send(command)
    B->>V: GetService (may be null)
    alt no validator registered
        B->>H: next(command)
        H-->>C: response
    else validator registered
        B->>V: ValidateAsync(command)
        alt valid
            B->>H: next(command)
            H-->>C: response
        else invalid
            B-->>W: throw ValidationException (JSON message)
            W-->>C: 400 problem details
        end
    end
```

The pieces:

| Piece | Responsibility |
| --- | --- |
| `AddCustomValidators` | Finds every `IValidator<T>` implementation in an assembly and registers it as transient. |
| `RequestValidationBehavior` | Resolves `IValidator<TRequest>` from the service provider and validates before calling `next`. |
| `StreamRequestValidationBehavior` | Does the same for stream requests (`IStreamRequest<T>`). Validation runs once, before the first item is produced. |
| `ValidatorExtension` | `HandleValidationAsync` and `HandleValidation` validate any request and throw `ValidationException` on failure. You can call them yourself outside the pipeline. |
| `ValidationResultModel<T>` | Builds the JSON string that becomes the exception message. |

## Install and register

```bash
dotnet add package Squirrel.Validation
```

Three things must be in place. The package does none of them for you except the first:

1. Register the validators with `AddCustomValidators`.
2. Add the behaviors to the Mediator pipeline in `AddMediator`.
3. Make sure the web layer has the exception handler (`Squirrel.Web`) so the exception becomes a 400.

```csharp
using System.Reflection;
using Squirrel.Validation;
using Squirrel.Validation.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCustomValidators(Assembly.GetExecutingAssembly());

builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors =
    [
        typeof(RequestValidationBehavior<,>),
    ];
    options.StreamPipelineBehaviors = [typeof(StreamRequestValidationBehavior<,>)];
});
```

> [!IMPORTANT]
> `AddCustomValidators` only registers validators. It does not add the pipeline behaviors. Without `RequestValidationBehavior<,>` in `PipelineBehaviors`, validators are registered but never run through Mediator.

### What `AddCustomValidators` does

| Aspect | Behavior |
| --- | --- |
| Discovery | Scrutor scans the assembly for classes assignable to `IValidator<>`. |
| Registered as | The implemented interfaces, so a class `CreateProductValidator : AbstractValidator<CreateProduct>` is registered as `IValidator<CreateProduct>`. |
| Lifetime | Transient. |
| Duplicates | `RegistrationStrategy.Skip`: if a service type is already registered, the scan does not replace it. |
| Which assembly | Only the assembly you pass. Validators in other assemblies are not found. Call the method once per assembly. |

> [!WARNING]
> The source contains a `TODO: problem with registering internal validators`. Scrutor's `AddClasses` default only includes public types. Declare validators as `public` (or call the scan with an assembly that exposes them as public). An `internal` validator is silently skipped.

## Writing a validator

Validators are plain FluentValidation classes. Nothing Squirrel-specific is needed.

```csharp
using FluentValidation;

public sealed record CreateProduct(string Name, decimal Price, string Sku) : ICommand<ProductDto>;

public sealed class CreateProductValidator : AbstractValidator<CreateProduct>
{
    public CreateProductValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Price).GreaterThan(0);
        RuleFor(x => x.Sku).NotEmpty().Matches("^[A-Z0-9-]{4,20}$");
    }
}
```

Place the validator next to the command, in the same assembly. It is picked up automatically when the assembly is scanned.

### Catalog product lookup

The Food Delivery Catalogs service validates a product ID before querying its database. Its `GetProductById.Of` factory explicitly calls validation; the application also registers request validation behavior. When adapting this pattern to Squirrel, choose where validation runs instead of assuming validator registration alone executes it. For example, with the pipeline behavior registered:

```csharp
using FluentValidation;
using Squirrel.Abstractions.Queries;

public sealed record GetProductById(long Id) : IQuery<ProductDto>;

public sealed class GetProductByIdValidator : AbstractValidator<GetProductById>
{
    public GetProductByIdValidator()
    {
        RuleFor(query => query.Id).GreaterThan(0);
    }
}
```

Here `ProductDto` is the application's response type. Scan the assembly containing this public validator and register `RequestValidationBehavior<,>` in the same `AddMediator` call used by the host. A non-positive ID fails before the handler runs; a positive ID for an absent product is a separate not-found error from the handler. With Squirrel's default global problem handler, these normally produce 400 and 404 respectively. See [the catalog exception example](/guide/modules/web/exception-handling#catalog-product-handler-to-http-response).

An explicit `HandleValidation` call is an alternative when constructing a request outside the pipeline, but calling it and also running the pipeline validator may validate the same request twice. Domain rules, such as whether a selected supplier exists, remain a separate business concern.

## The error format

On failure, `ValidationResultModel<TRequest>` serializes an object with Newtonsoft.Json and `HandleValidationAsync` passes that JSON string as the message of a `Squirrel.Core.Exception.ValidationException`.

```json
{
  "Message": "Validation failed for type CreateProduct",
  "Errors": [
    { "Field": "Name", "Message": "'Name' must not be empty." },
    { "Field": "Price", "Message": "'Price' must be greater than '0'." }
  ]
}
```

| Part | Meaning |
| --- | --- |
| `Message` | `Validation failed for type ` plus the request type's simple name. |
| `Errors[].Field` | The FluentValidation `PropertyName`. |
| `Errors[].Message` | The FluentValidation `ErrorMessage`. |

`ValidationException` derives from `BadRequestException`, which derives from `CustomException` with status code 400. `DefaultProblemDetailMapper` in `Squirrel.Web` maps it to 400. See [Exceptions](/guide/modules/core/exceptions) and [Exception handling](/guide/modules/web/exception-handling) for how the problem details response is produced.

> [!NOTE]
> The JSON is carried inside the exception message string. The client receives it as text in the problem details body, not as a structured `errors` dictionary. `IProblemDetailMapper` selects only the status code; to produce a structured `errors` object, implement a custom exception handler or problem-details writer that constructs that response.

> [!CAUTION]
> Two exception types share the simple name `ValidationException`: `FluentValidation.ValidationException` and `Squirrel.Core.Exception.ValidationException`. Squirrel's validator throws the Core one. When you catch it in a file that imports both namespaces, use an alias: `using ValidationException = Squirrel.Core.Exception.ValidationException;`.

## Calling validation manually

The extension methods work on any `IValidator<T>`. Use them in handlers, services, or tests.

| Method | Behavior |
| --- | --- |
| `Task<TRequest> HandleValidationAsync<TRequest>(this IValidator<TRequest>, TRequest, CancellationToken)` | Validates asynchronously. Returns the request when valid; throws `ValidationException` when not. |
| `TRequest HandleValidation<TRequest>(this IValidator<TRequest>, TRequest)` | Synchronous version. Use only when the validator has no async rules. |

```csharp
public sealed class ImportProductsHandler(IValidator<ProductRow> rowValidator)
    : ICommandHandler<ImportProducts, int>
{
    public async ValueTask<int> Handle(ImportProducts command, CancellationToken ct)
    {
        foreach (var row in command.Rows)
        {
            await rowValidator.HandleValidationAsync(row, ct);
        }

        return command.Rows.Count;
    }
}
```

## Behavior details worth knowing

- **No validator means no failure.** The behaviors call `GetService<IValidator<TRequest>>()`. A missing validator is not an error, so a typo in registration looks like "validation is off".
- **One validator per request type.** The behavior resolves a single `IValidator<TRequest>`. If you register several validators for the same request type, only the last registered one is resolved. Combine rules in one validator, or use `Include(...)` in FluentValidation.
- **`TResponse : class`.** Both behaviors constrain the response to a reference type. A command that returns a value type (for example `ICommand<int>`) does not match the open generic `RequestValidationBehavior<,>`, so it is not validated by this behavior.
- **The request is logged at debug level.** `LogDebug` serializes the request with `System.Text.Json`. Do not enable debug logging for these types in production if commands carry secrets or personal data.
- **Stream requests validate once, up front.** `StreamRequestValidationBehavior` validates before the first element is yielded. Errors never appear mid-stream.
- **Validators are transient and resolved per request.** Constructor-injected dependencies (a repository for a uniqueness check, for example) are resolved from the request's scope, because the behavior receives `IServiceProvider` from the pipeline.

> [!TIP]
> Put cheap shape checks (required, length, format) in the validator. Keep business invariants that need aggregate state in the domain model, where `DomainException` types are mapped to the right status code. See [Domain modeling](/guide/modules/core/domain-modeling).

## Usage scenarios

### 1. Minimal API with one validator per command

The common case: each command has a validator in the same assembly as the host.

```csharp
builder.Services.AddCustomValidators(typeof(Program).Assembly);

builder.Services.AddMediator(options =>
{
    options.PipelineBehaviors = [typeof(RequestValidationBehavior<,>)];
});
```

```csharp
public sealed class UpdatePriceValidator : AbstractValidator<UpdatePrice>
{
    public UpdatePriceValidator()
    {
        RuleFor(x => x.ProductId).NotEmpty();
        RuleFor(x => x.NewPrice).GreaterThan(0).LessThan(1_000_000);
    }
}
```

Why this configuration: one assembly, one scan call. A bad request fails fast with 400 and never reaches the handler or the database.

### 2. Modular monolith: one scan per module assembly

Each module owns its commands and validators. Scan every module assembly at startup.

```csharp
builder.Services.AddCustomValidators(typeof(CatalogModule).Assembly);
builder.Services.AddCustomValidators(typeof(OrdersModule).Assembly);
builder.Services.AddCustomValidators(typeof(BillingModule).Assembly);
```

Why this configuration: the scan only sees the assembly passed to it. `RegistrationStrategy.Skip` means a service type registered earlier is not replaced, so a later module cannot silently override an earlier validator for the same request. See [Modules](/guide/modules/web/modules) for the module registration pattern.

### 3. Pipeline ordering: validate before caching and transactions

Put validation early so invalid requests never touch the cache, the transaction or the database.

```csharp
builder.Services.AddMediator(options =>
{
    options.PipelineBehaviors =
    [
        typeof(DiagnosticsPipelineBehavior<,>),
        typeof(LoggingBehavior<,>),
        typeof(RequestValidationBehavior<,>),
        typeof(CachingBehavior<,>),
        typeof(EfTxBehavior<,>),
    ];
});
```

Why this configuration: logging and metrics still record rejected requests, validation rejects bad input, and only valid requests reach caching and the transaction behavior. Check the Mediator documentation to confirm which end of the array is outermost for your version before relying on this order. See [CQRS and pipeline](/guide/modules/core/commands-and-queries) for each behavior.

### 4. Async rules with an injected dependency

A uniqueness check needs the database. The validator takes a dependency through its constructor.

```csharp
public sealed class RegisterUserValidator : AbstractValidator<RegisterUser>
{
    public RegisterUserValidator(IUserReadRepository users)
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress();

        RuleFor(x => x.Email)
            .MustAsync(async (email, ct) => !await users.ExistsByEmailAsync(email, ct))
            .WithMessage("Email is already registered.");
    }
}
```

Why this configuration: `RequestValidationBehavior` awaits `ValidateAsync`, so async rules work. Always pass the cancellation token through. Keep the check cheap, and still enforce the unique index in the database, because two concurrent requests can both pass the check.

### 5. Streaming query

Stream requests use the stream behavior.

```csharp
builder.Services.AddMediator(options =>
{
    options.StreamPipelineBehaviors = [typeof(StreamRequestValidationBehavior<,>)];
});
```

```csharp
public sealed record ExportOrders(DateOnly From, DateOnly To) : IStreamQuery<OrderDto>;

public sealed class ExportOrdersValidator : AbstractValidator<ExportOrders>
{
    public ExportOrdersValidator()
    {
        RuleFor(x => x.To).GreaterThanOrEqualTo(x => x.From);
    }
}
```

Why this configuration: the range is checked once before the first row streams, so a bad range returns 400 instead of an aborted response.

### 6. Validating without the pipeline

Use the extension in a background job or a message consumer, where there is no Mediator request.

```csharp
public sealed class OrderImportJob(IValidator<ImportRow> validator, ILogger<OrderImportJob> logger)
{
    public async Task RunAsync(IEnumerable<ImportRow> rows, CancellationToken ct)
    {
        foreach (var row in rows)
        {
            try
            {
                await validator.HandleValidationAsync(row, ct);
            }
            catch (Squirrel.Core.Exception.ValidationException ex)
            {
                logger.LogWarning("Skipping invalid row: {Details}", ex.Message);
            }
        }
    }
}
```

Why this configuration: the same validator and the same error format are reused outside HTTP. The caller decides what a failure means (skip, dead-letter, retry).

## Testing

Test validators directly with FluentValidation's own API. No host is needed.

```csharp
public class CreateProductValidatorTests
{
    private readonly CreateProductValidator _validator = new();

    [Fact]
    public async Task Empty_name_is_rejected()
    {
        var result = await _validator.ValidateAsync(new CreateProduct("", 10m, "ABC-123"));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public async Task HandleValidationAsync_throws_ValidationException_with_json_message()
    {
        var act = () => _validator.HandleValidationAsync(new CreateProduct("", 0m, "x"));

        var ex = await Assert.ThrowsAsync<Squirrel.Core.Exception.ValidationException>(act);
        Assert.Contains("Validation failed for type CreateProduct", ex.Message);
    }
}
```

To test the behavior itself, build a `ServiceCollection` with `AddCustomValidators` and logging, resolve the validator from the provider, and construct `RequestValidationBehavior<TRequest, TResponse>` with it and a stub `next` delegate.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Invalid requests reach the handler | The behavior is not in `PipelineBehaviors`, or the validator is not registered (wrong assembly, or `internal` class). |
| Validator is skipped for a command that returns `int` or another value type | Both behaviors constrain `TResponse` to `class`. Wrap the value in a record or class. |
| Response is 500, not 400 | The web exception handler or problem details mapper is not registered. See [Exception handling](/guide/modules/web/exception-handling). |
| Ambiguous `ValidationException` compile error | Both `FluentValidation` and `Squirrel.Core.Exception` are imported. Add an alias. |
| Second validator for the same request is ignored | Only one `IValidator<TRequest>` is resolved. Merge rules into one validator. |
| Secrets appear in debug logs | The behavior serializes the request at debug level. Raise the log level for `Squirrel.Validation`. |

## Next steps

- [Commands and queries](/guide/modules/core/commands-and-queries) for the pipeline and the behavior order.
- [Exceptions](/guide/modules/core/exceptions) for how `ValidationException` and its status code are produced.
- [Exception handling](/guide/modules/web/exception-handling) for the 400 response.
- [Endpoints](/guide/modules/web/endpoints) for wiring commands to HTTP routes.
