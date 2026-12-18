---
title: Exception handling and problem details
description: Turn exceptions into RFC 9457 problem details responses with Squirrel.Web AddCustomProblemDetails, status code mappers and typed problem results.
---

# Exception handling and problem details

`AddCustomProblemDetails` in `Squirrel.Web.ProblemDetail` configures ASP.NET Core so that an unhandled exception becomes an `application/problem+json` response. The status code comes from `IProblemDetailMapper` implementations, with a built-in fallback that understands the exception types in `Squirrel.CoreKit`. The package is `Squirrel.Web`.

## At a glance

- **Package:** `Squirrel.Web`
- **Namespaces:** `Squirrel.Web.ProblemDetail`, `Squirrel.Web.ProblemDetail.HttpResults`; the mapper contract is `Squirrel.Abstractions.Web.Problem.IProblemDetailMapper`
- **Install:** `dotnet add package Squirrel.Web`
- **Registration:** `builder.AddCustomProblemDetails(Assembly[] scanAssemblies, Action<ProblemDetailsOptions>? configure = null, bool useExceptionHandler = true, bool useCustomProblemDetailsService = false)`
- **Key types:** `DefaultExceptionHandler`, `ProblemDetailsService`, `ProblemDetailsWriter`, `IProblemDetailMapper`, `NotFoundHttpProblemResult` and the other `*HttpProblemResult` classes

## Why problem details

A client that calls your API needs a predictable error shape. RFC 9457 (which replaced RFC 7807) defines one: a JSON object with `type`, `title`, `status`, `detail` and `instance`, served as `application/problem+json`. ASP.NET Core supports it through `IProblemDetailsService`. Squirrel adds the part that is specific to a service built on `Squirrel.CoreKit`: deciding the status code from the exception type, and adding a `traceId` so a client report can be matched to a log entry.

## The three registration modes

The two `bool` parameters select how the module wires things. The parameters are checked in this order:

| Mode | `useExceptionHandler` | `useCustomProblemDetailsService` | What is registered |
| --- | --- | --- | --- |
| 1. Exception handler (default) | `true` | ignored | `DefaultExceptionHandler` as `IExceptionHandler`, plus `AddProblemDetails()`. |
| 2. Custom service | `false` | `true` | `ProblemDetailsService` as `IProblemDetailsService`, `ProblemDetailsWriter` as `IProblemDetailsWriter`, then `AddProblemDetails(configure)`. |
| 3. Customize callback | `false` | `false` | `AddProblemDetails` with a `CustomizeProblemDetails` callback that builds the body from the exception. |

In every mode the module then scans `scanAssemblies` for `IProblemDetailMapper` implementations and registers them as singletons.

> [!IMPORTANT]
> The `configure` delegate is applied only in mode 2. In modes 1 and 3 it is accepted but ignored. Use mode 2 if you need to set `ProblemDetailsOptions` through this method, or call `builder.Services.AddProblemDetails(...)` yourself.

Use mode 1 unless you have a reason not to. It uses the framework's own `IProblemDetailsService`, so status code pages and the rate limiter keep their expected status codes (see [Gotchas](#gotchas)).

### Mode 1: exception handler

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly]);

var app = builder.Build();

app.UseExceptionHandler();
```

`AddExceptionHandler<DefaultExceptionHandler>()` registers the handler, but ASP.NET Core only calls it when the exception handler middleware runs. Call `app.UseExceptionHandler()` with no arguments.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Exception middleware
    participant H as DefaultExceptionHandler
    participant X as IProblemDetailMapper
    participant P as IProblemDetailsService
    C->>M: Request
    M->>M: Endpoint throws
    M->>H: TryHandleAsync(exception)
    H->>X: GetMappedStatusCodes(exception)
    X-->>H: Status code
    H->>P: WriteAsync(problem details)
    P-->>C: application/problem+json
```

`DefaultExceptionHandler.TryHandleAsync` does this:

1. Logs the exception at error level.
2. Computes the status code (see [Status code mapping](#status-code-mapping)) and sets it on the response.
3. Builds a `ProblemDetails` object with the fields below.
4. Calls `IProblemDetailsService.WriteAsync` and returns `true`, so the exception is considered handled.

### The problem details body

| Field | Value |
| --- | --- |
| `status` | The mapped status code. |
| `title` | `exception.GetType().Name`, for example `NotFoundException`. |
| `detail` | `exception.Message`. |
| `instance` | The request, formatted as `METHOD /path`, for example `GET /api/v1/orders/42`. |
| `type` | Filled in by ASP.NET Core for the status code. |
| `traceId` (extension) | `Activity.Current.Id`, or `HttpContext.TraceIdentifier` when no activity exists. |
| `stackTrace` (extension) | `exception.StackTrace`, only when the environment is `Development`. |

A response for a missing order looks like this:

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.5",
  "title": "NotFoundException",
  "status": 404,
  "detail": "Order 42 was not found.",
  "instance": "GET /api/v1/orders/42",
  "traceId": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
}
```

> [!WARNING]
> `detail` is the raw exception message. A message from a database or HTTP client can contain internal names or addresses. Throw exceptions with messages that are safe to show, or map the exception type to a generic one before it reaches the pipeline.

## Catalog product: handler to HTTP response

The Food Delivery Catalogs service separates its product endpoint, query handler and missing-product exception. The handler throws `ProductNotFoundException` when a product cannot be found, instead of constructing an HTTP response. The exception derives from the application's `AppException` and carries status 404.

In that application, `Program.cs` calls `AddServiceDefaults()` before building the host. The shared defaults call `AddCustomProblemDetails` and scan referenced assemblies. After building, `UseDefaultServices()` calls `UseExceptionHandler` with `AllowStatusCode404Response = true` and also calls `UseStatusCodePages()`. The latter handles eligible responses that have a status code but no body; it is distinct from catching a thrown exception. The product endpoint dispatches its query and does not catch the not-found exception itself.

The following example adapts the exception flow to Squirrel; it is not a copy of the `BuildingBlocks` namespaces used by Catalogs. Squirrel's default `IExceptionHandler` writes the mapped 404 directly, so this example uses `UseExceptionHandler()` without copying the Catalogs application's options. It does not add status-code pages, authentication or API versioning.

Register the real Mediator before Squirrel's core services, register problem details once, and place the exception middleware before mapping endpoints:

```csharp
using Mediator;
using Squirrel.Abstractions.Queries;
using Squirrel.Core.Extensions;
using Squirrel.Web.ProblemDetail;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMediator(options => options.ServiceLifetime = ServiceLifetime.Scoped);
builder.AddCoreServices();
builder.AddCustomProblemDetails([typeof(Program).Assembly]);

var app = builder.Build();
app.UseExceptionHandler();

app.MapGet("/products/{id:long}", async (long id, IQueryBus queries, CancellationToken ct) =>
    Results.Ok(await queries.SendAsync(new GetProductById(id), ct)));

app.Run();
```

Add the query, handler and exception in the application assembly. This example uses a deterministic stand-in for a database so the missing-product case can be tried without infrastructure:

```csharp
using Squirrel.Abstractions.Queries;
using Squirrel.Core.Exception;

public sealed record ProductDto(long Id, string Name);

public sealed record GetProductById(long Id) : IQuery<ProductDto>;

public sealed class ProductNotFoundException(long id)
    : NotFoundAppException($"Product with id '{id}' not found");

public sealed class GetProductByIdHandler : IQueryHandler<GetProductById, ProductDto>
{
    public ValueTask<ProductDto> Handle(GetProductById query, CancellationToken cancellationToken)
    {
        if (query.Id != 1)
            throw new ProductNotFoundException(query.Id);

        return ValueTask.FromResult(new ProductDto(1, "Sample product"));
    }
}
```

Install `Squirrel.Web`, `Mediator.Abstractions` and `Mediator.SourceGenerator` in the application project; `Squirrel.Web` references the Squirrel core package. Run the application on a known port and request a missing product:

```bash
dotnet run --urls http://localhost:5000
```

```bash
curl -i -H "Accept: application/problem+json" http://localhost:5000/products/42
```

With no custom mapper registered, the response is HTTP 404 with `title` `ProductNotFoundException`, `detail` `Product with id '42' not found`, and `instance` `GET /products/42`. The `traceId` identifies the request; Development responses also include a stack trace. A request for `/products/1` returns the product. The endpoint does not catch the exception: it propagates through the query bus and middleware to `DefaultExceptionHandler`.

In a real catalog handler, replace the stand-in lookup with the database query, pass the cancellation token, and throw only when the requested product is absent. Register any required repository in dependency injection. Check for custom `IProblemDetailMapper` implementations in every scanned assembly: even one custom mapper replaces the default mapper for the whole application.

## Status code mapping

`Squirrel.Abstractions.Web.Problem.IProblemDetailMapper` has one member:

```csharp
public interface IProblemDetailMapper
{
    int GetMappedStatusCodes(Exception? exception);
}
```

When no mapper is registered, the module uses an internal `DefaultProblemDetailMapper`. It evaluates a `switch` and returns the first match:

| Exception type | Status |
| --- | --- |
| `ConflictException` | its `StatusCode` (409) |
| `ValidationException` (`Squirrel.Core.Exception`) | its `StatusCode` (400) |
| `BadRequestException` | its `StatusCode` (400) |
| `NotFoundException` | its `StatusCode` (404) |
| `HttpResponseException` | its `StatusCode` |
| `HttpRequestException` | the response status code carried by the exception |
| `DbUpdateConcurrencyException` | 409 |
| `DbUpdateException` | 500 |
| `BadHttpRequestException` | 400 |
| `ArgumentOutOfRangeException` | 400 |
| `OperationCanceledException` | 499 |
| `AppException` | its `StatusCode` |
| `DomainException` | its `StatusCode` |
| `ArgumentException` | 400 |
| anything else, or `null` | 500 |

The order matters because some types derive from others: `ArgumentOutOfRangeException` is listed before `ArgumentException`. See [Core exceptions](/guide/modules/core/exceptions) for the exception hierarchy and the `StatusCode` of each type.

> [!NOTE]
> `UnAuthorizedException`, `ForbiddenException` and `IdentityException` are not in the switch, so the default mapper returns 500 for them. Add a custom mapper if your code throws them inside the request pipeline.

### Writing a custom mapper

Implement `IProblemDetailMapper` in any assembly you pass to `AddCustomProblemDetails`. The mapper is registered as a singleton by the scan, so it must not hold scoped state.

```csharp
using Squirrel.Abstractions.Web.Problem;
using Squirrel.Core.Exception;
using Microsoft.AspNetCore.Http;

namespace Orders.Api;

public class OrdersProblemDetailMapper : IProblemDetailMapper
{
    public int GetMappedStatusCodes(Exception? exception) =>
        exception switch
        {
            UnAuthorizedException => StatusCodes.Status401Unauthorized,
            ForbiddenException => StatusCodes.Status403Forbidden,
            ConflictException => StatusCodes.Status409Conflict,
            NotFoundException => StatusCodes.Status404NotFound,
            ValidationException => StatusCodes.Status400BadRequest,
            _ => StatusCodes.Status500InternalServerError,
        };
}
```

> [!WARNING]
> The handler asks the registered mappers for a status and takes the result of the first one in the container's order. The remaining mappers and the built-in default are not consulted. A custom mapper must therefore cover every exception type you care about, including the ones the default would have handled.

## Mode 2: custom problem details service

Mode 2 replaces the framework service with `ProblemDetailsService`.

```csharp
builder.AddCustomProblemDetails(
    [typeof(Program).Assembly],
    configure: options =>
    {
        options.CustomizeProblemDetails = context =>
        {
            context.ProblemDetails.Extensions["service"] = "orders-api";
        };
    },
    useExceptionHandler: false,
    useCustomProblemDetailsService: true
);
```

`ProblemDetailsService.WriteAsync`:

1. Throws `ArgumentNullException` if the context, its `ProblemDetails` or its `HttpContext` is null.
2. Returns without writing when the response has started or the status code is below 400.
3. Takes the exception from `IExceptionHandlerFeature` or `context.Exception`, logs it, maps the status code, and replaces `context.ProblemDetails` with a new object that has the same fields as in mode 1.
4. Picks the first `IProblemDetailsWriter` whose `CanWrite` returns `true` and calls it. If none matches, it logs a warning.

`ProblemDetailsWriter` always returns `true` from `CanWrite`. Its `WriteAsync` runs `ProblemDetailsOptions.CustomizeProblemDetails`, sets `Status` from the response if it is null, and writes JSON with the content type `application/problem+json`.

## Mode 3: customize callback

```csharp
builder.AddCustomProblemDetails(
    [typeof(Program).Assembly],
    useExceptionHandler: false,
    useCustomProblemDetailsService: false
);
```

This mode keeps the framework service and sets `CustomizeProblemDetails` so that every problem details response is rebuilt from `IExceptionHandlerFeature.Error` (or `context.Exception`) with the same mapping and body as the other modes.

## Typed problem results

Endpoints that return a problem without throwing can use the result types in `Squirrel.Web.ProblemDetail.HttpResults`.

| Type | Status | Factory |
| --- | --- | --- |
| `InternalHttpProblemResult` | 500 | `TypedResultsExtensions.InternalProblem(...)` |
| `UnAuthorizedHttpProblemResult` | 401 | `TypedResultsExtensions.UnAuthorizedProblem(...)` |
| `NotFoundHttpProblemResult` | 404 | none (internal constructor) |
| `ConflictHttpProblemResult` | 409 | none (internal constructor) |
| `ForbiddenHttpProblemResult` | 403 | none (internal constructor) |

Each class wraps `ProblemHttpResult`, implements `IResult`, `IStatusCodeHttpResult`, `IContentTypeHttpResult`, `IValueHttpResult` and `IEndpointMetadataProvider`, and exposes `ProblemDetails`, `StatusCode` and `ContentType`. The constructor throws `ArgumentException` if the `ProblemDetails.Status` is already set to a different code, and sets it when it is null. `PopulateMetadata` adds a `ProducesResponseType(typeof(ProblemDetails), status)` so the OpenAPI document lists the response.

Use these types as the `TResult` arguments of an endpoint interface; see [Minimal endpoints](/guide/modules/web/endpoints).

## Gotchas

- **No exception, no useful status in modes 2 and 3.** In both modes the code computes the status from the exception. When a response reaches the service without an exception (a 404 from status code pages, or a 429 from the rate limiter), the mapper is called with `null`, which maps to 500 and overwrites the response status. This follows from reading `ProblemDetailsService` and the `CustomizeProblemDetails` callback; the repository has no test for it. Prefer mode 1 when you also use `AddCustomRateLimit` or status code pages.
- **The exception is logged twice in mode 1.** `TryHandleAsync` logs once, then the problem detail builder logs again with the machine name and trace id.
- **`UseExceptionHandler()` is your job.** Without it, an unhandled exception falls through to the server's default 500 page.
- **`AddCustomRateLimit` needs `IProblemDetailsService`.** Its rejection callback resolves the service from the request services. Call `AddCustomProblemDetails` (or `AddProblemDetails`) in any host that uses the rate limiter.

## Usage scenarios

### API with the default mapper

Use this when your handlers throw the `Squirrel.CoreKit` exceptions and the default status codes are right.

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly]);

var app = builder.Build();
app.UseExceptionHandler();
```

There are no configuration keys and so no environment variables. A thrown `NotFoundException` yields 404, a `ValidationException` yields 400 and an unknown exception yields 500.

Why this configuration: it is the smallest setup. Stack traces are added in `Development` only.

### API with a custom status mapping

Use this when you throw `UnAuthorizedException` or `ForbiddenException` and want 401 and 403.

```csharp
builder.AddCustomProblemDetails([typeof(Program).Assembly, typeof(OrdersProblemDetailMapper).Assembly]);
```

With `OrdersProblemDetailMapper` from above in one of the scanned assemblies, the handler uses it instead of the default switch.

Why this configuration: the mapper decides everything once it exists, so keep the fallback `_ => 500` branch and the types you rely on in the same switch.

### Per-service metadata through a custom service

Use this when every error response must carry a service name for log correlation.

```csharp
builder.AddCustomProblemDetails(
    [typeof(Program).Assembly],
    configure: o => o.CustomizeProblemDetails = c => c.ProblemDetails.Extensions["service"] = "orders-api",
    useExceptionHandler: false,
    useCustomProblemDetailsService: true
);
```

Why this configuration: it is the only mode that applies the `configure` delegate through this method. Be aware of the null-exception behavior described in [Gotchas](#gotchas).

### Production service that hides internals

Use this when responses must not expose stack traces.

```bash
ASPNETCORE_ENVIRONMENT=Production
```

Why this configuration: the `stackTrace` extension is added only when the environment is `Development`. Any other environment name omits it. The `detail` field still contains the exception message, so review those messages.

## Next steps

- [Core exceptions](/guide/modules/core/exceptions) lists each exception type and its status code.
- [Minimal endpoints](/guide/modules/web/endpoints) uses the typed problem results in endpoint signatures.
- [CORS, rate limiting, compression and versioning](/guide/modules/web/http-pipeline) covers the rate limiter that writes through the problem details service.
