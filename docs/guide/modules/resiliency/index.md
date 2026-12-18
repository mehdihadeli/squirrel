---
title: Resiliency
description: Retry, timeout, circuit breaker and bulkhead for outgoing HTTP calls in Squirrel services, built on Polly and Microsoft.Extensions.Http.Resilience, with service discovery and typed HttpClient registration.
---

# Resiliency

`Squirrel.Resiliency` makes outgoing HTTP calls tolerate slow and failing dependencies. It configures a shared set of Polly strategies (retry with exponential backoff and jitter, timeouts, circuit breaker) from one options class, applies them to every `HttpClient` by default, turns on .NET service discovery, and offers helpers to register typed or named HTTP clients whose base address comes from configuration.

## At a glance

- **Package:** `Squirrel.Resiliency`
- **Namespaces:** `Squirrel.Resiliency`, `Squirrel.Resiliency.HttpClient`, `Squirrel.Resiliency.Options`
- **Install:** `dotnet add package Squirrel.Resiliency`
- **Registration:** `builder.AddCustomResiliency(globalHttpClientResiliency: true)`; per client: `AddCustomHttpClient<...>()`, `ConfigureStandardResilienceHandler()`, `ConfigureDefaultResilienceHandler()`
- **Options:** `PolicyOptions` (section `PolicyOptions`), `HttpClientOptions` (your derived class, any section)
- **Key types:** `PolicyOptions`, `RetryPolicyOptions`, `TimeoutPolicyOptions`, `CircuitBreakerPolicyOptions`, `BulkheadPolicyOptions`, `HttpClientOptions`
- **Built on:** Polly 8, `Microsoft.Extensions.Http.Resilience`, `Microsoft.Extensions.ServiceDiscovery`

## Why resiliency matters

A service that calls other services fails in new ways. A dependency can be slow, return `5xx`, rate-limit you, or disappear for thirty seconds during a deployment. Without protection, threads and connections pile up behind the slow call and the failure spreads to your callers.

| Strategy | Problem it solves | Behavior |
| --- | --- | --- |
| Timeout | A call hangs and holds resources | Cancels the call after a limit. |
| Retry | Transient failures (network blip, momentary `503`) | Repeats the call with growing delays and random jitter. |
| Circuit breaker | A dependency is down and every call wastes time failing | After enough failures it opens and rejects calls immediately for a break period, then lets a trial call through. |
| Bulkhead | One slow dependency uses all concurrency | Limits parallel calls and queued calls. |

```mermaid
flowchart LR
    A[Your code] --> B[HttpClient]
    B --> C[Total timeout]
    C --> D[Retry]
    D --> E[Circuit breaker]
    E --> F[Attempt timeout]
    F --> G[(Remote service)]
    E -.->|open| X[Fail fast]
```

## Install and register

```bash
dotnet add package Squirrel.Resiliency
```

```csharp
using Squirrel.Resiliency;

var builder = WebApplication.CreateBuilder(args);

builder.AddCustomResiliency();
```

### `AddCustomResiliency`

| Parameter | Default | Effect |
| --- | --- | --- |
| `globalHttpClientResiliency` | `true` | When `true`, every `HttpClient` created by `IHttpClientFactory` gets service discovery and the standard resilience handler configured from `PolicyOptions`. When `false`, only the shared pipelines and policies are registered and you opt in per client. |

What it registers:

| Registration | Detail |
| --- | --- |
| Service discovery | `AddServiceDiscovery()` with `AllowAllSchemes = true`, so `https+http://service-name` style addresses and plain `http` both resolve. |
| `PolicyOptions` | Validated options bound from the `PolicyOptions` section. |
| Global HTTP client defaults | With `globalHttpClientResiliency`, `ConfigureHttpClientDefaults` adds service discovery and `AddStandardResilienceHandler()` to all clients, with the values below. |
| Resilience pipeline | A named Polly pipeline `"shared-resilience-pipeline"` for non-HTTP work: retry, circuit breaker (failure ratio `0.2`), timeout. |
| `AsyncPolicyWrap<HttpResponseMessage>` | Singleton Polly v7-style policy wrap for HTTP calls. |
| `AsyncPolicyWrap` | Singleton Polly v7-style policy wrap for non-HTTP calls. |

## Options: `PolicyOptions`

Bound from the `PolicyOptions` configuration section. Environment variable form: `PolicyOptions__{Group}__{Property}`.

```json
{
  "PolicyOptions": {
    "RetryPolicyOptions": { "Count": 3 },
    "TimeoutPolicyOptions": { "TimeoutInSeconds": 30 },
    "CircuitBreakerPolicyOptions": {
      "DurationOfBreak": 30,
      "ExceptionsAllowedBeforeBreaking": 4,
      "SamplingDuration": 60
    }
  }
}
```

```bash
PolicyOptions__RetryPolicyOptions__Count=5
PolicyOptions__TimeoutPolicyOptions__TimeoutInSeconds=10
PolicyOptions__CircuitBreakerPolicyOptions__DurationOfBreak=60
```

| Group | Property | Default | Used by | Meaning |
| --- | --- | --- | --- | --- |
| `RetryPolicyOptions` | `Count` | `3` | HTTP and shared pipelines | Maximum retry attempts. |
| `RetryPolicyOptions` | `BackoffPower` | `2` | Nothing | Declared but not read. The backoff type is fixed to exponential with jitter. |
| `TimeoutPolicyOptions` | `TimeoutInSeconds` | `30` | HTTP and shared pipelines | Attempt timeout, total request timeout and `HttpClient.Timeout` for the client helpers. |
| `CircuitBreakerPolicyOptions` | `DurationOfBreak` | `30` | All | Seconds the circuit stays open. |
| `CircuitBreakerPolicyOptions` | `ExceptionsAllowedBeforeBreaking` | `4` | All | Used as `MinimumThroughput`: the number of calls in the sampling window before the breaker can trip. |
| `CircuitBreakerPolicyOptions` | `SamplingDuration` | `60` | HTTP and shared pipelines | Window in seconds used to measure failures. |
| `BulkheadPolicyOptions` | `MaxParallelization` | `10` | Nothing | Declared but not read. The bulkhead policies use fixed values (3 parallel, 6 queued). |
| `BulkheadPolicyOptions` | `MaxQueuingActions` | `5` | Nothing | Declared but not read. |

> [!WARNING]
> `BackoffPower`, `MaxParallelization` and `MaxQueuingActions` are not applied. Changing them has no effect. The bulkhead in the policy wraps is hard coded to 3 concurrent and 6 queued executions.

> [!IMPORTANT]
> Polly requires the attempt timeout to be shorter than the circuit breaker sampling duration, and Polly validates it at startup. The source comments say to keep `SamplingDuration` at least twice `TimeoutInSeconds`. If you raise the timeout, raise `SamplingDuration` with it, or the HTTP pipeline fails validation when the client is first created.

## The HTTP pipeline in detail

`AddCustomResiliency` and `ConfigureStandardResilienceHandler` configure `AddStandardResilienceHandler()` like this:

| Strategy | Setting from `PolicyOptions` | Other values |
| --- | --- | --- |
| Total request timeout | `TimeoutInSeconds` | Applies across all retries. |
| Attempt timeout | `TimeoutInSeconds` | Applies to one try. |
| Retry | `Count` | Exponential backoff with jitter. Handles the standard transient HTTP failures (`5xx`, `408`, network errors). |
| Circuit breaker | `DurationOfBreak`, `SamplingDuration`, `ExceptionsAllowedBeforeBreaking` as minimum throughput | `ShouldHandle` counts only `408 Request Timeout` and `429 Too Many Requests` as failures. |

> [!NOTE]
> Both the attempt and the total request timeout use `TimeoutInSeconds`. Because the total timeout equals one attempt timeout, a call that uses its full attempt time leaves no room for a retry. If you want retries to be possible after slow attempts, set a smaller attempt timeout through your own `AddStandardResilienceHandler().Configure(...)` on that client.

> [!CAUTION]
> The circuit breaker counts only `408` and `429` responses. A dependency that returns `500` or `503` still triggers retries but does not open the circuit. If you want the circuit to open for server errors, override `ShouldHandle` in your own configuration.

### `ConfigureDefaultResilienceHandler()`

An alternative custom pipeline named `CustomPipeline`, built with `AddResilienceHandler`: retry (exponential, jitter), circuit breaker (failure ratio `0.2`, same `ShouldHandle` as above) and a single timeout. Use it when you do not want the standard handler's extra strategies (such as a rate limiter) on a client.

| Method | Pipeline |
| --- | --- |
| `ConfigureStandardResilienceHandler()` | Standard handler (rate limiter, total timeout, retry, circuit breaker, attempt timeout) with Squirrel's values. |
| `ConfigureDefaultResilienceHandler()` | Custom pipeline: retry, circuit breaker, timeout. |

> [!WARNING]
> Do not combine `AddCustomResiliency()` with `globalHttpClientResiliency: true` and `ConfigureStandardResilienceHandler()` on the same client. The global default already adds the standard handler, so the client would get two of them. Either keep the global default and add nothing, or pass `false` and add the handler per client.

## Typed and named HTTP clients

`AddCustomHttpClient` registers a client whose base address comes from a validated options class and whose timeout comes from `PolicyOptions`. It also adds header propagation, so headers such as the correlation id flow to the downstream call.

| Overload | Registers |
| --- | --- |
| `AddCustomHttpClient<TClient, TImplementation, TClientOptions>(configureClient)` | A typed client: inject `TClient`, implemented by `TImplementation`. |
| `AddCustomHttpClient<TClient, TClientOptions>(configureClient)` | A typed client where the client class is its own implementation. |
| `AddCustomHttpClient<TClientOptions>(clientName, configureClient)` | A named client for `IHttpClientFactory.CreateClient(clientName)`. |

`TClientOptions` derives from `HttpClientOptions`, which has one property `BaseAddress`. It is registered with `AddValidationOptions<T>()`, so it binds from the section named after the options type and fails startup validation when `BaseAddress` is missing.

```csharp
public class CatalogClientOptions : HttpClientOptions { }

public interface ICatalogClient
{
    Task<ProductDto?> GetProductAsync(Guid id, CancellationToken ct);
}

public class CatalogClient(HttpClient http) : ICatalogClient
{
    public Task<ProductDto?> GetProductAsync(Guid id, CancellationToken ct) =>
        http.GetFromJsonAsync<ProductDto>($"api/v1/products/{id}", ct);
}
```

```csharp
builder.AddCustomResiliency();
builder.Services.AddCustomHttpClient<ICatalogClient, CatalogClient, CatalogClientOptions>();
```

```json
{
  "CatalogClientOptions": { "BaseAddress": "https://catalog.internal/" }
}
```

```bash
CatalogClientOptions__BaseAddress=https://catalog.internal/
```

`configureClient` runs last, so it can add default headers or an authorization header:

```csharp
builder.Services.AddCustomHttpClient<ICatalogClient, CatalogClient, CatalogClientOptions>(
    (sp, client) => client.DefaultRequestHeaders.Add("X-Api-Version", "1"));
```

> [!NOTE]
> The helpers read `PolicyOptions` and set `HttpClient.Timeout` from `TimeoutInSeconds`. `HttpClient.Timeout` defaults to 100 seconds and would otherwise cut the Polly timeout short or outlast it.

## Using the shared pipeline for non-HTTP work

The pipeline `"shared-resilience-pipeline"` is registered with Polly's dependency injection. Resolve it through `ResiliencePipelineProvider`:

```csharp
public class ExchangeRateService(ResiliencePipelineProvider<string> pipelines, IRateStore store)
{
    private readonly ResiliencePipeline _pipeline = pipelines.GetPipeline("shared-resilience-pipeline");

    public ValueTask<decimal> GetRateAsync(string currency, CancellationToken ct) =>
        _pipeline.ExecuteAsync(async token => await store.GetRateAsync(currency, token), ct);
}
```

The pipeline retries on exceptions with exponential backoff, opens a circuit at a failure ratio of `0.2` over the sampling duration, and enforces the timeout.

The two singleton policy wraps (`AsyncPolicyWrap<HttpResponseMessage>` and `AsyncPolicyWrap`) can be injected into your own clients when you prefer the Polly v7 policy API. They retry (not on `404`), circuit break after a failure count, bulkhead with 3 parallel and 6 queued executions, and wrap everything in a pessimistic timeout.

## Usage scenarios

### 1. Default: every outgoing call protected

```csharp
builder.AddCustomResiliency();
```

Nothing else needed. Any `HttpClient` from `IHttpClientFactory` or any typed client gets service discovery and the standard handler configured from `PolicyOptions`. Why this configuration: it gives all clients, including those inside libraries, a baseline of timeouts and retries with a single line.

### 2. Strict dependency that must fail fast

```json
{
  "PolicyOptions": {
    "RetryPolicyOptions": { "Count": 1 },
    "TimeoutPolicyOptions": { "TimeoutInSeconds": 5 },
    "CircuitBreakerPolicyOptions": { "DurationOfBreak": 15, "SamplingDuration": 20, "ExceptionsAllowedBeforeBreaking": 5 }
  }
}
```

Why this configuration: a user-facing request should not wait 30 seconds. A short timeout, one retry and a sampling window of at least twice the timeout keep latency bounded.

### 3. Flaky partner API that benefits from more retries

```json
{
  "PolicyOptions": {
    "RetryPolicyOptions": { "Count": 5 },
    "TimeoutPolicyOptions": { "TimeoutInSeconds": 20 },
    "CircuitBreakerPolicyOptions": { "SamplingDuration": 60, "DurationOfBreak": 45 }
  }
}
```

Why this configuration: background jobs can tolerate longer waits and gain from more retries. Exponential backoff with jitter prevents a thundering herd when the partner recovers. Make the calls idempotent, since retries can repeat a `POST`.

### 4. Opt-in per client instead of global

```csharp
builder.AddCustomResiliency(globalHttpClientResiliency: false);

builder.Services
    .AddHttpClient("payments", c => c.BaseAddress = new Uri("https://payments.internal"))
    .ConfigureStandardResilienceHandler();

builder.Services.AddHttpClient("webhooks"); // no resilience handler
```

Why this configuration: some clients (long-polling, streaming downloads, webhooks with their own retry logic) should not be retried or time-limited by the standard handler.

### 5. Lighter custom pipeline

```csharp
builder.AddCustomResiliency(globalHttpClientResiliency: false);

builder.Services
    .AddHttpClient<IInventoryClient, InventoryClient>()
    .ConfigureDefaultResilienceHandler();
```

Why this configuration: retry, circuit breaker and timeout only, without the rate limiter and the other strategies of the standard handler.

### 6. Service discovery with Aspire

```csharp
builder.AddCustomResiliency();

builder.Services.AddCustomHttpClient<ICatalogClient, CatalogClient, CatalogClientOptions>();
```

```bash
CatalogClientOptions__BaseAddress=https+http://catalog
```

Why this configuration: with Aspire, the app host injects service endpoints and service discovery resolves the logical name `catalog` to a real address. `AllowAllSchemes = true` lets both `https` and `http` endpoints resolve. See [Aspire integrations](/guide/modules/aspire-integrations).

### 7. Protecting a database or cache call

```csharp
var pipeline = pipelines.GetPipeline("shared-resilience-pipeline");

var rows = await pipeline.ExecuteAsync(
    async token => await db.Orders.Where(o => o.CustomerId == id).ToListAsync(token),
    ct);
```

Why this configuration: the shared pipeline is not limited to HTTP. Use it around any call that can fail transiently. Do not wrap operations that are not safe to repeat.

## Testing

- Test your client code with a fake `HttpMessageHandler` that returns `503` twice and then `200`, and assert the final result. The standard handler's retry delays make real timings slow, so reduce `RetryPolicyOptions__Count` and the timeouts in tests.
- Disable resilience in unit tests by constructing the typed client directly with `new HttpClient(fakeHandler)`.
- To test the circuit breaker, use a smaller `SamplingDuration` and `DurationOfBreak`, call the client more than `ExceptionsAllowedBeforeBreaking` times with `429` responses, and assert that the next call throws `BrokenCircuitException` immediately.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Startup or first request fails with a Polly options validation error | `SamplingDuration` is shorter than twice `TimeoutInSeconds`, or another invalid combination. Raise `SamplingDuration`. |
| Requests run twice as many retries as expected | The client has both the global handler and `ConfigureStandardResilienceHandler()`. |
| The circuit never opens for a failing service | The breaker only counts `408` and `429`. |
| Calls cancel after 30 seconds although the service is slow by design | `TimeoutInSeconds` is the per-attempt and the total limit. Raise it or configure a separate handler for that client. |
| `BaseAddress` validation error at startup | The `HttpClientOptions` section is missing or empty. Its name is the options type name. |
| Changing `BackoffPower` or bulkhead settings does nothing | These properties are not read. |
| `Invalid URI` for a service-discovery address | Use the `https+http://name` form (or `http://name`) and make sure service discovery configuration or the Aspire reference exists. |

## Next steps

- [Email](/guide/modules/email) for outbound services that benefit from retries.
- [Aspire integrations](/guide/modules/aspire-integrations) for service discovery in local environments.
- [OpenTelemetry](/guide/modules/opentelemetry) to see retries and circuit state in traces and metrics.
- [Web](/guide/modules/web) for the incoming side of the HTTP pipeline, including header propagation.
