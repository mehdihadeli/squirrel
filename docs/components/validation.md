# Squirrel.Validation

FluentValidation registration by assembly scanning.

## Install

```bash
dotnet add package Squirrel.Validation
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCustomValidators(typeof(CreateOrderValidator).Assembly);
```

| Parameter | Purpose |
| --- | --- |
| `assembly` | Assembly scanned for `AbstractValidator<T>` implementations. |

Validators are registered as transient, as their implemented `IValidator<T>` interfaces, using the Skip strategy so existing registrations are kept.

## Validation behaviors

`RequestValidationBehavior` and `StreamRequestValidationBehavior` are not registered automatically. Register them in your mediator pipeline when you need request validation. Failures throw `Squirrel.Core.Exception.ValidationException`.

## Example

```csharp
public sealed class CreateOrderValidator : AbstractValidator<CreateOrder>
{
    public CreateOrderValidator()
    {
        RuleFor(command => command.CustomerId).NotEmpty();
    }
}
```
