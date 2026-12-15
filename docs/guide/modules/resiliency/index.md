# Resiliency

`Squirrel.Resiliency` adds retry, circuit breaker, bulkhead, and timeout policies to `HttpClient`.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `ConfigureStandardResilienceHandler()` | `IHttpClientBuilder` | Applies the standard resilience handler. |
| `ConfigureDefaultResilienceHandler()` | `IHttpClientBuilder` | Applies the module's default resilience handler. |

## Install

```bash
dotnet add package Squirrel.Resiliency
```

## Register

```csharp
builder.Services
    .AddHttpClient("catalog", client => client.BaseAddress = new Uri("https://catalog.example.com"))
    .ConfigureStandardResilienceHandler();
```

## Policy defaults

`PolicyOptions` groups the policy options.

| Options class | Property | Default |
| --- | --- | --- |
| `RetryPolicyOptions` | `Count` | `3` |
| `RetryPolicyOptions` | `BackoffPower` | `2` |
| `CircuitBreakerPolicyOptions` | `DurationOfBreak` | `30` |
| `CircuitBreakerPolicyOptions` | `ExceptionsAllowedBeforeBreaking` | `4` |
| `CircuitBreakerPolicyOptions` | `SamplingDuration` | `60` |
| `BulkheadPolicyOptions` | `MaxParallelization` | `10` |
| `BulkheadPolicyOptions` | `MaxQueuingActions` | `5` |
| `TimeoutPolicyOptions` | `TimeoutInSeconds` | `30` |

The configuration section name that binds `PolicyOptions` is not documented here. Confirm it in the `Squirrel.Resiliency` source before you bind these values from appsettings.

## Next steps

- [Email](/guide/modules/email) for outbound calls that can use these policies.
- [Web](/guide/modules/web) for the server-side pipeline.
