# Security

`Squirrel.Security` adds API key authentication to an ASP.NET Core application and defines the authorization policies and ProblemDetails responses that go with it.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddCustomApiKeyAuthentication()` | `WebApplicationBuilder` | Registers the API key scheme as the default authentication scheme and adds the policies below. |

The module also registers `InMemoryGetApiKeyQuery` as `IGetApiKeyQuery`. Replace it with your own implementation to load keys from a database or secret store.

## Policies

| Policy | Purpose |
| --- | --- |
| `OnlyCustomers` | Allows customer API keys. |
| `OnlyAdmins` | Allows administrator API keys. |
| `OnlyThirdParties` | Allows third-party API keys. |

## Install

```bash
dotnet add package Squirrel.Security
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCustomApiKeyAuthentication();

var app = builder.Build();

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/admin/status", () => Results.Ok("ok"))
   .RequireAuthorization("OnlyAdmins");

app.Run();
```

## Error responses

- Missing or invalid credentials return `401` using `UnauthorizedProblemDetails`.
- Authenticated callers without the required policy return `403` using `ForbiddenProblemDetails`, with the title `ForbiddenException`.

## Replace the key store

Implement `IGetApiKeyQuery` with your own lookup (for example, a database query) and register it in the container. Check the interface definition in the `Squirrel.Security` source for its members. Register your implementation after calling `AddCustomApiKeyAuthentication()` so it takes precedence over the in-memory default.

## Next steps

- [Web](/guide/modules/web) for the endpoints that use these policies.
- [Core](/guide/modules/core) for JWT and OAuth options.
