# Squirrel.Resiliency

Service discovery and HTTP resilience policies for `HttpClient`.

## Install

```bash
dotnet add package Squirrel.Resiliency
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCustomResiliency(globalHttpClientResiliency: true);
```

| Parameter | Default | Purpose |
| --- | --- | --- |
| `globalHttpClientResiliency` | `true` | Applies the default resilience handler to every `HttpClient`. |

The registration adds service discovery. Use the extension methods below to attach handlers to individual clients.

| Method | Purpose |
| --- | --- |
| `ConfigureStandardResilienceHandler` | Applies the standard resilience handler to an `IHttpClientBuilder`. |
| `ConfigureDefaultResilienceHandler` | Applies the default resilience handler to an `IHttpClientBuilder`. |
| `AddCustomHttpClient<TClient, TImpl, TClientOptions>` | Registers a typed client whose base address comes from `TClientOptions`. |

## Configuration

`PolicyOptions` is bound from the `PolicyOptions` section. Environment variables use `__`, for example `PolicyOptions__RetryPolicyOptions__Count`.

| Property | Default | Purpose |
| --- | --- | --- |
| `RetryPolicyOptions:Count` | `3` | Retry attempts. |
| `RetryPolicyOptions:BackoffPower` | `2` | Exponential backoff base. |
| `CircuitBreakerPolicyOptions:ExceptionsAllowedBeforeBreaking` | `4` | Failures before the circuit opens. |
| `CircuitBreakerPolicyOptions:DurationOfBreak` | `30` | Seconds the circuit stays open. |
| `CircuitBreakerPolicyOptions:SamplingDuration` | `60` | Sampling window in seconds. |
| `TimeoutPolicyOptions:TimeoutInSeconds` | `30` | Per-request timeout. |
| `BulkheadPolicyOptions:MaxParallelization` | `10` | Declared, but the bulkhead policy uses fixed values in code. |
| `BulkheadPolicyOptions:MaxQueuingActions` | `5` | Declared, but the bulkhead policy uses fixed values in code. |

```json
{
  "PolicyOptions": {
    "RetryPolicyOptions": { "Count": 5 },
    "TimeoutPolicyOptions": { "TimeoutInSeconds": 10 }
  }
}
```

## Known issues

- The bulkhead settings are declared but not applied. The policy is created with fixed values (3 parallel, 6 queued).
