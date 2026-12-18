---
title: Minimal endpoints
description: Write class-based minimal API endpoints with Squirrel.Web, bind HttpCommand and HttpQuery parameters, and map them into versioned route groups.
---

# Minimal endpoints

Squirrel.Web lets you write each HTTP endpoint as its own class that implements `Squirrel.Abstractions.Web.MinimalApi.IMinimalEndpoint`. `AddMinimalEndpoints` finds those classes by assembly scan and `MapMinimalEndpoints` maps them into API-versioned route groups. The package is `Squirrel.Web`; the registration code lives in `Squirrel.Web.Minimal.Extensions`.

## At a glance

- **Package:** `Squirrel.Web`
- **Namespaces:** `Squirrel.Web.Minimal`, `Squirrel.Web.Minimal.Extensions`, `Squirrel.Abstractions.Web.MinimalApi` (contracts)
- **Install:** `dotnet add package Squirrel.Web`
- **Registration:** `builder.AddMinimalEndpoints(params Assembly[])`, then `app.MapMinimalEndpoints()`
- **Key types:** `IMinimalEndpoint`, `ICommandMinimalEndpoint<...>`, `IQueryMinimalEndpoint<...>`, `HttpCommand<TRequest>`, `HttpQuery`, `TypedResultsExtensions`

## Why class-based endpoints

A lambda in `Program.cs` is fine for one route. A service with dozens of routes ends up with a long `Program.cs`, and each lambda mixes routing, binding and dispatch. Putting one endpoint in one class gives each route a name, a file and its own tests, and the type signature documents the possible responses. The endpoint classes do not hold business logic: they bind the request and hand a command or query to the bus.

```mermaid
sequenceDiagram
    participant C as Client
    participant E as Endpoint class
    participant B as ICommandBus or IQueryBus
    participant H as Handler
    C->>E: HTTP request
    E->>B: SendAsync(command or query)
    B->>H: Dispatch
    H-->>B: Result
    B-->>E: Result
    E-->>C: Typed result
```

## The endpoint contracts

Every endpoint implements `IMinimalEndpoint`:

| Member | Type | Meaning |
| --- | --- | --- |
| `GroupName` | `string` | Name of the versioned API group and the OpenAPI tag. |
| `PrefixRoute` | `string` | Route prefix for the endpoint's group, for example `/api/v1/orders`. |
| `Version` | `double` | API version this endpoint belongs to. |
| `MapEndpoint(IEndpointRouteBuilder)` | `RouteHandlerBuilder` | Adds the route to the builder you receive. |

Two families of interfaces extend it. They add a typed `HandleAsync` so the class signature records which results it can return.

| Interface | `HandleAsync` signature | Use for |
| --- | --- | --- |
| `ICommandMinimalEndpoint<TRequest, TParameters>` | `Task<IResult> HandleAsync([AsParameters] TParameters)` | State-changing routes. `TParameters : IHttpCommand<TRequest>`. |
| `ICommandMinimalEndpoint<TRequest, TParameters, TResult1>` | `Task<TResult1>` | One possible result. |
| `ICommandMinimalEndpoint<TRequest, TParameters, TResult1, TResult2>` | `Task<Results<TResult1, TResult2>>` | Two possible results. Three and four result variants also exist. |
| `IQueryMinimalEndpoint<TParameters>` | `Task<IResult> HandleAsync([AsParameters] TParameters)` | Read routes. `TParameters : IHttpQuery`. |
| `IQueryMinimalEndpoint<TParameters, TResult1>` | `Task<TResult1>` | One possible result. Two, three and four result variants also exist. |

Every `TResult` type parameter is constrained to `IResult`.

There are also the more generic `IMinimalEndpoint<TResult>`, `IMinimalEndpoint<TRequest, TResult>` and variants with up to three dependencies. Their `HandleAsync` takes an `HttpContext` plus the request and dependencies as plain parameters, with no `[AsParameters]` binding.

`IMinimalEndpointDefinition` is a separate, smaller contract with one method, `MapEndpoint(IEndpointRouteBuilder)` returning `IEndpointRouteBuilder`. `AddMinimalEndpoints` does not scan for it; it is only a contract you can use yourself.

## HttpCommand and HttpQuery

`Squirrel.Web.Minimal.HttpCommand<TRequest>` and `Squirrel.Web.Minimal.HttpQuery` are positional records used as `[AsParameters]` types. ASP.NET Core binds each constructor parameter from the request or from DI, so the handler receives everything in one object.

| Type | Parameters | Bound from |
| --- | --- | --- |
| `HttpCommand<TRequest>` | `TRequest Request` | Request body (a complex type). |
|  | `HttpContext HttpContext` | The current request. |
|  | `ICommandBus CommandBus` | Dependency injection. |
|  | `CancellationToken CancellationToken` | The request-aborted token. |
| `HttpQuery` | `HttpContext HttpContext` | The current request. |
|  | `IQueryBus QueryBus` | Dependency injection. |
|  | `CancellationToken CancellationToken` | The request-aborted token. |

`HttpQuery` has no request member. For a query that needs route or query-string values, define your own record that implements `IHttpQuery` and add the extra parameters. See [Queries with route values](#queries-with-route-values) below.

> [!NOTE]
> `ICommandBus` and `IQueryBus` must be registered in the container. They come from `Squirrel.CoreKit`; see [Commands and queries](/guide/modules/core/commands-and-queries).

## Writing a command endpoint

This endpoint creates an order and returns either `201 Created` or a `401` problem response.

```csharp
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Web.MinimalApi;
using Squirrel.Web.Minimal;
using Squirrel.Web.Minimal.Extensions;
using Squirrel.Web.ProblemDetail.HttpResults;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Orders.Api.Endpoints;

public record CreateOrderRequest(string CustomerId, decimal Total);

public record CreateOrder(string CustomerId, decimal Total) : ICommand<Guid>;

internal sealed class CreateOrderEndpoint
    : ICommandMinimalEndpoint<
        CreateOrderRequest,
        HttpCommand<CreateOrderRequest>,
        Created<Guid>,
        UnAuthorizedHttpProblemResult
    >
{
    public string GroupName => "Orders";
    public string PrefixRoute => "/api/v{version:apiVersion}/orders";
    public double Version => 1.0;

    public RouteHandlerBuilder MapEndpoint(IEndpointRouteBuilder builder) =>
        builder
            .MapPost("/", HandleAsync)
            .WithName("CreateOrder")
            .WithSummary("Creates an order");

    public async Task<Results<Created<Guid>, UnAuthorizedHttpProblemResult>> HandleAsync(
        [AsParameters] HttpCommand<CreateOrderRequest> parameters
    )
    {
        var (request, httpContext, commandBus, cancellationToken) = parameters;

        if (httpContext.User.Identity?.IsAuthenticated != true)
        {
            return TypedResultsExtensions.UnAuthorizedProblem(detail: "Sign in to place an order.");
        }

        var id = await commandBus.SendAsync(new CreateOrder(request.CustomerId, request.Total), cancellationToken);

        return TypedResults.Created($"/api/v1/orders/{id}", id);
    }
}
```

Points to check in this sample:

- The `PrefixRoute` contains `{version:apiVersion}`. The module registers the URL segment version reader, so that constraint is what lets a client send the version in the path. `Version` is the value the group maps to (`1.0`).
- `TypedResultsExtensions.UnAuthorizedProblem` comes from `Squirrel.Web.Minimal.Extensions`; `Created<T>` and `TypedResults` come from `Microsoft.AspNetCore.Http.HttpResults`.
- `HttpCommand<TRequest>` is a record, so it deconstructs into its four members in declaration order.

## Writing a query endpoint

```csharp
using Squirrel.Abstractions.Queries;
using Squirrel.Abstractions.Web.MinimalApi;
using Squirrel.Web.Minimal;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Orders.Api.Endpoints;

public record OrderDto(Guid Id, string CustomerId, decimal Total);

public record GetOrders : IQuery<IReadOnlyList<OrderDto>>;

internal sealed class GetOrdersEndpoint : IQueryMinimalEndpoint<HttpQuery, Ok<IReadOnlyList<OrderDto>>>
{
    public string GroupName => "Orders";
    public string PrefixRoute => "/api/v{version:apiVersion}/orders";
    public double Version => 1.0;

    public RouteHandlerBuilder MapEndpoint(IEndpointRouteBuilder builder) =>
        builder.MapGet("/", HandleAsync).WithName("GetOrders");

    public async Task<Ok<IReadOnlyList<OrderDto>>> HandleAsync([AsParameters] HttpQuery parameters)
    {
        var orders = await parameters.QueryBus.SendAsync(new GetOrders(), parameters.CancellationToken);

        return TypedResults.Ok(orders);
    }
}
```

### Queries with route values

`IHttpQuery` requires three `init` properties: `HttpContext`, `QueryBus` and `CancellationToken`. Implement it on your own record and add the route value as an extra parameter.

```csharp
using Squirrel.Abstractions.Queries;
using Squirrel.Abstractions.Web.MinimalApi;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Orders.Api.Endpoints;

public record GetOrderById(Guid Id) : IQuery<OrderDto?>;

public record GetOrderParameters(
    Guid Id,
    HttpContext HttpContext,
    IQueryBus QueryBus,
    CancellationToken CancellationToken
) : IHttpQuery;

internal sealed class GetOrderByIdEndpoint
    : IQueryMinimalEndpoint<GetOrderParameters, Ok<OrderDto>, NotFound>
{
    public string GroupName => "Orders";
    public string PrefixRoute => "/api/v{version:apiVersion}/orders";
    public double Version => 1.0;

    public RouteHandlerBuilder MapEndpoint(IEndpointRouteBuilder builder) =>
        builder.MapGet("/{id:guid}", HandleAsync).WithName("GetOrderById");

    public async Task<Results<Ok<OrderDto>, NotFound>> HandleAsync([AsParameters] GetOrderParameters parameters)
    {
        var order = await parameters.QueryBus.SendAsync(new GetOrderById(parameters.Id), parameters.CancellationToken);

        return order is null ? TypedResults.NotFound() : TypedResults.Ok(order);
    }
}
```

## Registering and mapping

```csharp
builder.AddCustomVersioning();
builder.AddMinimalEndpoints(typeof(Program).Assembly);

var app = builder.Build();

app.MapMinimalEndpoints();
```

### What AddMinimalEndpoints does

`AddMinimalEndpoints` scans the assemblies you pass with Scrutor and registers every non-abstract class assignable to `IMinimalEndpoint` as `IMinimalEndpoint` with the `Scoped` lifetime. It uses the `Append` strategy, so several endpoints are all kept. Non-public classes are included (`publicOnly: false`), which is why `internal sealed` endpoints work.

> [!WARNING]
> If you call `AddMinimalEndpoints()` with no arguments, the scan covers the assemblies referenced by `Squirrel.Web` and `Squirrel.Web` itself, not your application assembly. Pass `typeof(Program).Assembly` or another assembly that contains your endpoints; otherwise no endpoint is found and every route returns 404.

### What MapMinimalEndpoints does

1. It creates a scope and resolves every `IMinimalEndpoint`.
2. It groups the endpoints by `GroupName`. For each group it calls `NewVersionedApi(name: GroupName)` and `WithTags(GroupName)`.
3. Within a group it collects the distinct `Version` values in ascending order.
4. For each version it takes the `PrefixRoute` of the first endpoint with that version, calls `MapGroup(prefix)`, then `HasApiVersion(version)` and `MapToApiVersion(version)`.
5. It calls `MapEndpoint` on every endpoint of that group and version, passing the versioned group as the builder.

```mermaid
flowchart TD
    A["Resolve all IMinimalEndpoint"] --> B["Group by GroupName"]
    B --> C["NewVersionedApi and WithTags"]
    C --> D["For each distinct Version"]
    D --> E["MapGroup with PrefixRoute of first endpoint"]
    E --> F["HasApiVersion and MapToApiVersion"]
    F --> G["MapEndpoint for each endpoint"]
```

Consequences you should plan for:

- `MapMinimalEndpoints` relies on API versioning. Call `AddCustomVersioning()` (or your own `AddApiVersioning`) first; see [CORS, rate limiting, compression and versioning](/guide/modules/web/http-pipeline).
- All endpoints of one group and version share the `PrefixRoute` of the first one the container returns. Keep the prefix identical across them, or you cannot predict which one wins.
- The scope used for resolution is disposed when `MapMinimalEndpoints` returns. Do not capture scoped services in the endpoint's constructor and use them from `HandleAsync`; take dependencies from the `[AsParameters]` record or from method parameters instead.

## Typed problem results

`Squirrel.Web.Minimal.Extensions.TypedResultsExtensions` builds problem results whose status code is fixed:

| Method | Returns | Status |
| --- | --- | --- |
| `InternalProblem(title, detail, instance, type, extensions)` | `InternalHttpProblemResult` | 500 |
| `UnAuthorizedProblem(title, detail, instance, type, extensions)` | `UnAuthorizedHttpProblemResult` | 401 |

All parameters are optional. `extensions` is an `IDictionary<string, object?>` copied into the `ProblemDetails.Extensions` dictionary. These result types implement `IEndpointMetadataProvider`, so a `Results<...>` return type adds the matching `ProducesResponseType` to the OpenAPI description. The same applies to `NotFoundHttpProblemResult` (404), `ConflictHttpProblemResult` (409) and `ForbiddenHttpProblemResult` (403), but those three have internal constructors and no factory in `TypedResultsExtensions`. Create 404, 409 and 403 responses by throwing the matching exception, or by returning the standard `TypedResults.NotFound()`, `TypedResults.Conflict()` and `TypedResults.Forbid()`.

## Testing endpoints

Because the logic sits in handlers, test endpoints at the HTTP level with `WebApplicationFactory`. Replace `ICommandBus` or `IQueryBus` with a fake to assert on the command your endpoint sends.

```csharp
public class CreateOrderEndpointTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Should_ReturnUnauthorized_When_UserIsAnonymous()
    {
        var client = factory.WithWebHostBuilder(b => b.UseEnvironment("Test")).CreateClient();

        var response = await client.PostAsJsonAsync("/api/v1/orders", new CreateOrderRequest("c-1", 25m));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
```

The sample assumes xUnit and Shouldly. The Web test projects in this repository do not yet contain endpoint tests.

## Usage scenarios

### Single version, one group

Use this when you start a new service and have one API generation.

```csharp
builder.AddCustomVersioning();
builder.AddMinimalEndpoints(typeof(Program).Assembly);
```

All endpoints return `Version => 1.0` and `GroupName => "Orders"`. No configuration keys apply; the module has no endpoint options.

Why this configuration: one group, one version gives the simplest route table. The default version is `1.0` and `AssumeDefaultVersionWhenUnspecified` is on, so clients that send no version get version 1.

### Two versions of the same group

Use this when you change a response shape and keep the old one for existing clients.

```csharp
internal sealed class GetOrdersV2Endpoint : IQueryMinimalEndpoint<HttpQuery, Ok<IReadOnlyList<OrderV2Dto>>>
{
    public string GroupName => "Orders";
    public string PrefixRoute => "/api/v{version:apiVersion}/orders";
    public double Version => 2.0;

    public RouteHandlerBuilder MapEndpoint(IEndpointRouteBuilder builder) =>
        builder.MapGet("/", HandleAsync).WithName("GetOrdersV2");

    public async Task<Ok<IReadOnlyList<OrderV2Dto>>> HandleAsync([AsParameters] HttpQuery parameters) =>
        TypedResults.Ok(await parameters.QueryBus.SendAsync(new GetOrdersV2(), parameters.CancellationToken));
}
```

Why this configuration: both versions share a `GroupName`, so OpenAPI shows one tag, but `MapMinimalEndpoints` builds a separate versioned group for each `Version`. Reporting of supported versions is enabled, so responses carry the `api-supported-versions` header.

### Endpoints split across assemblies

Use this when feature libraries ship their own endpoints.

```csharp
builder.AddMinimalEndpoints(
    typeof(Program).Assembly,
    typeof(Catalog.Api.CatalogEndpoints).Assembly,
    typeof(Billing.Api.BillingEndpoints).Assembly
);
```

Why this configuration: each assembly is scanned, and each endpoint is appended. If you rely on the module-based approach instead, see [Modules and the gateway](/guide/modules/web/modules).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Every route returns 404 | `AddMinimalEndpoints()` called without your assembly, or `MapMinimalEndpoints()` never called. |
| Mapping fails at startup | `AddCustomVersioning()` (or `AddApiVersioning`) is probably missing; `MapMinimalEndpoints` builds versioned groups and needs the versioning services. |
| An endpoint throws `ObjectDisposedException` | It uses a scoped service captured in its constructor; the mapping scope is already disposed. |
| The URL segment version is ignored | `PrefixRoute` lacks the `{version:apiVersion}` constraint. |

## Next steps

- [Exception handling and problem details](/guide/modules/web/exception-handling) covers what happens when a handler throws.
- [CORS, rate limiting, compression and versioning](/guide/modules/web/http-pipeline) explains the versioning defaults used here.
- [Commands and queries](/guide/modules/core/commands-and-queries) describes the buses behind `HttpCommand<TRequest>` and `HttpQuery`.
- [Abstractions interfaces](/guide/modules/abstractions/interfaces) lists the endpoint contracts.
