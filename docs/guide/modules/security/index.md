---
title: Security
description: Squirrel.Security provides API key authentication, role policies, JWT bearer authentication and token generation for ASP.NET Core services.
---

# Security

`Squirrel.Security` adds two authentication mechanisms to a Squirrel service: an API key scheme (`X-Api-Key` header) with three ready-made authorization policies, and a JWT bearer setup with a token generation service. Types live in the `Squirrel.Security`, `Squirrel.Security.ApiKey`, `Squirrel.Security.ApiKey.Authorization` and `Squirrel.Security.Jwt` namespaces.

## At a glance

- **Package:** `Squirrel.Security` (depends on `Squirrel.CoreKit` and `Microsoft.AspNetCore.Authentication.JwtBearer`)
- **Namespaces:** `Squirrel.Security`, `Squirrel.Security.ApiKey`, `Squirrel.Security.ApiKey.Authorization`, `Squirrel.Security.Jwt`
- **Install:** `dotnet add package Squirrel.Security`
- **Registration methods:** `AddCustomApiKeyAuthentication` (on `WebApplicationBuilder`), `AddCustomJwtAuthentication` (on `IHostApplicationBuilder`), `AddCustomJwtAuthorization` (on `IServiceCollection`)
- **Key types:** `IGetApiKeyQuery`, `ApiKey`, `ApiKeyAuthenticationHandler`, `Policies`, `Roles`, `IJwtService`, `JwtService`, `ClaimPolicy`, `RolePolicy`, `ISecurityContextAccessor`
- **Options:** `Squirrel.Core.Security.JwtOptions` (section `JwtOptions`)

The two mechanisms are independent. Use one, or both when you serve different clients (for example, third-party integrations by API key and users by JWT). JWT setup is documented in [JWT authentication](/guide/modules/security/jwt).

## How authentication fits in a request

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Authentication middleware
    participant H as ApiKeyAuthenticationHandler
    participant Q as IGetApiKeyQuery
    participant Z as Authorization policy
    participant E as Endpoint
    C->>A: Request with X-Api-Key
    A->>H: HandleAuthenticateAsync
    H->>Q: ExecuteAsync(providedKey)
    Q-->>H: ApiKey or null
    H-->>A: Ticket with Name and Role claims
    A->>Z: Evaluate policy
    alt Policy satisfied
        Z->>E: Run endpoint
    else No credentials or unknown key
        Z-->>C: 401 problem details
    else Role missing
        Z-->>C: 403 problem details
    end
```

## API key authentication

### Registering

```csharp
using Squirrel.Security.ApiKey;
using Squirrel.Security.ApiKey.Authorization;

var builder = WebApplication.CreateBuilder(args);

builder.AddCustomApiKeyAuthentication();

var app = builder.Build();

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/admin/status", () => Results.Ok("ok"))
   .RequireAuthorization(Policies.OnlyAdmins);

app.Run();
```

`AddCustomApiKeyAuthentication` does the following:

1. Calls `AddAuthentication` and sets both `DefaultAuthenticateScheme` and `DefaultChallengeScheme` to the scheme `ApiKey`.
2. Adds the scheme through `AddApiKeySupport` using `ApiKeyAuthenticationHandler`.
3. Adds three authorization policies, each with a requirement and a handler.
4. Registers `InMemoryGetApiKeyQuery` as `IGetApiKeyQuery` with `TryAddSingleton`, so an earlier registration of your own implementation wins.

> [!IMPORTANT]
> Because the scheme becomes the default authenticate and challenge scheme, this method is not designed to be combined with another default scheme. If you also use JWT, register the scheme with `AddApiKeySupport` and name it explicitly on each endpoint (see the scenarios below).

### How a key is read

The handler looks for the header `X-Api-Key` (constant `ApiKeyConstants.HeaderName`) and, if the header is absent, for a query string parameter with the same name. An empty or whitespace value is treated as no credentials.

| Situation | Result |
| --- | --- |
| No header and no query parameter | `NoResult` (anonymous). Policies fail and the challenge is a `401`. |
| Key not found by `IGetApiKeyQuery` | `NoResult` (same as above) |
| Key found | Success with a `ClaimTypes.Name` claim set to `ApiKey.Owner` and one `ClaimTypes.Role` claim per entry in `ApiKey.Roles` |

> [!WARNING]
> Query string keys end up in access logs, browser history and proxy logs. Prefer the header. The query string fallback exists for clients that cannot set headers.

### Roles and policies

| Role (`Roles`) | Value |
| --- | --- |
| `Roles.Customer` | `Customer` |
| `Roles.Admin` | `Admin` |
| `Roles.ThirdParty` | `Third Party` |

| Policy (`Policies`) | Requirement | Succeeds when |
| --- | --- | --- |
| `Policies.OnlyCustomers` | `OnlyCustomersRequirement` | The principal is in role `Customer` |
| `Policies.OnlyAdmins` | `OnlyAdminsRequirement` | The principal is in role `Admin` |
| `Policies.OnlyThirdParties` | `OnlyThirdPartiesRequirement` | The principal is in role `Third Party` |

The policy name equals the constant name, for example `"OnlyAdmins"`.

### Error responses

| Status | Cause | Body |
| --- | --- | --- |
| `401` | Challenge with no valid key | `application/problem+json` using `UnauthorizedProblemDetails` (title `UnauthorizedException`, status 401) |
| `403` | Authenticated but the policy failed | `application/problem+json` using `ForbiddenProblemDetails` (title `ForbiddenException`, status 403), serialized in camelCase |

The handler writes these responses itself, so they do not pass through the [exception handler](/guide/modules/web/exception-handling).

### Replacing the key store

The default store contains three hard-coded sample keys (a customer, an admin and a third party).

> [!CAUTION]
> `InMemoryGetApiKeyQuery` holds fixed example keys that are visible in the source repository. Anyone can use them. Replace `IGetApiKeyQuery` before deploying.

`IGetApiKeyQuery` has one method, `Task<ApiKey?> ExecuteAsync(string providedApiKey)`. `ApiKey` is immutable: `Id` (`int`), `Owner`, `Key`, `Created` (`DateTime`) and `Roles` (`IReadOnlyCollection<string>`). `Owner`, `Key` and `Roles` must not be null.

```csharp
using Squirrel.Security.ApiKey;

public sealed class DbGetApiKeyQuery(IDbContextFactory<SecurityDbContext> factory) : IGetApiKeyQuery
{
    public async Task<ApiKey?> ExecuteAsync(string providedApiKey)
    {
        await using var db = await factory.CreateDbContextAsync();
        var hash = ApiKeyHasher.Hash(providedApiKey); // your own hashing helper

        var row = await db.ApiKeys.AsNoTracking()
            .SingleOrDefaultAsync(x => x.KeyHash == hash && !x.Revoked);

        return row is null
            ? null
            : new ApiKey(row.Id, row.Owner, providedApiKey, row.CreatedAt, row.Roles);
    }
}
```

Register it **before** calling `AddCustomApiKeyAuthentication`, because the default is added with `TryAddSingleton`:

```csharp
builder.Services.AddSingleton<IGetApiKeyQuery, DbGetApiKeyQuery>();
builder.AddCustomApiKeyAuthentication();
```

> [!NOTE]
> The default registration is a singleton, so your store must be thread-safe. If it needs a scoped service such as a `DbContext`, inject `IDbContextFactory` as shown above instead of the context itself.

### Policies for custom roles

The built-in policies depend on the three role names. If your keys carry other roles, define your own policy:

```csharp
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("Partners", policy => policy
        .AddAuthenticationSchemes(ApiKeyAuthenticationOptions.DefaultScheme)
        .RequireRole("Partner"));
```

## Reading the caller

`Squirrel.Security.Jwt.ISecurityContextAccessor` exposes `UserId`, `Role`, `JwtToken` and `IsAuthenticated` from the current `HttpContext`. The implementation `SecurityContextAccessor` reads `ClaimTypes.NameIdentifier` and the first `ClaimTypes.Role` claim.

> [!NOTE]
> Nothing in `Squirrel.Security` registers `ISecurityContextAccessor`. Register it yourself with `AddHttpContextAccessor()` and `AddScoped<ISecurityContextAccessor, SecurityContextAccessor>()`. API key principals have no `NameIdentifier` claim (only `Name` and `Role`), so `UserId` is `null` for them.

## Usage scenarios

### Internal job calling a protected endpoint

A scheduler triggers a report with one key. In development and tests the sample store is enough; in production you swap the store.

```csharp
builder.AddCustomApiKeyAuthentication();

app.UseAuthentication();
app.UseAuthorization();

app.MapPost("/reports/run", RunReport).RequireAuthorization(Policies.OnlyThirdParties);
```

Why this configuration: it uses only the built-in policy and role, so there is no custom code. Pair it with the configuration-backed store below before going live.

### Keys loaded from configuration

A small service with a handful of keys kept in a secret store.

```csharp
public sealed class ConfigGetApiKeyQuery(IOptions<ApiKeyStoreOptions> options) : IGetApiKeyQuery
{
    public Task<ApiKey?> ExecuteAsync(string providedApiKey)
    {
        var provided = Encoding.UTF8.GetBytes(providedApiKey);

        var entry = options.Value.Keys.FirstOrDefault(k =>
            CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(k.Key), provided));

        return Task.FromResult(entry is null
            ? null
            : new ApiKey(entry.Id, entry.Owner, entry.Key, DateTime.UtcNow, entry.Roles));
    }
}

public sealed class ApiKeyStoreOptions
{
    public List<ApiKeyEntry> Keys { get; set; } = [];
}

public sealed record ApiKeyEntry(int Id, string Owner, string Key, string[] Roles);
```

```csharp
builder.Services.AddConfigurationOptions<ApiKeyStoreOptions>();
builder.Services.AddSingleton<IGetApiKeyQuery, ConfigGetApiKeyQuery>();
builder.AddCustomApiKeyAuthentication();
```

```bash
ApiKeyStoreOptions__Keys__0__Id=1
ApiKeyStoreOptions__Keys__0__Owner=nightly-job
ApiKeyStoreOptions__Keys__0__Key=<secret from the vault>
ApiKeyStoreOptions__Keys__0__Roles__0=Third Party
```

Why this configuration: rotating a key means changing the environment, with no database. `FixedTimeEquals` keeps the comparison time independent of how many characters match. `AddConfigurationOptions` comes from `Squirrel.Core` (see [Core utilities](/guide/modules/core/utilities)).

### API keys and JWT side by side

Machine clients use API keys, people use JWTs.

```csharp
builder.AddCustomJwtAuthentication(builder.Configuration);
builder.Services.AddCustomJwtAuthorization(
    rolePolicies: [new RolePolicy("Staff", ["admin", "support"])]);

builder.Services.AddAuthentication().AddApiKeySupport(_ => { });
builder.Services.AddSingleton<IGetApiKeyQuery, DbGetApiKeyQuery>();

app.MapGet("/machine", () => "ok").RequireAuthorization(policy => policy
    .AddAuthenticationSchemes(ApiKeyAuthenticationOptions.DefaultScheme)
    .RequireRole(Roles.ThirdParty));

app.MapGet("/staff", () => "ok").RequireAuthorization("Staff");
```

Why this configuration: `AddCustomApiKeyAuthentication` would make `ApiKey` the default scheme and break endpoints that rely on the JWT default. Registering the scheme with `AddApiKeySupport` and choosing it per endpoint keeps both working. The built-in `OnlyThirdParties` policy has no scheme restriction, so this scenario uses `RequireRole` with an explicit scheme. Roles in JWTs created by `JwtService` are lower-cased, which is why the `Staff` policy lists lower-case names.

### Integration tests with the sample keys

```csharp
var client = factory.CreateClient();
client.DefaultRequestHeaders.Add("X-Api-Key", "5908D47C-85D3-4024-8C2B-6EC9464398AD");

var response = await client.GetAsync("/admin/status");
response.EnsureSuccessStatusCode();
```

Why this configuration: the sample admin key carries all three roles, so it reaches every built-in policy. Never reuse these values outside tests.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `401` with a valid key | `app.UseAuthentication()` is missing or placed after `UseAuthorization()` |
| `403` with a valid key | The key lacks the role the policy requires. Role names are case-sensitive and `Third Party` contains a space |
| Custom `IGetApiKeyQuery` is ignored | It was registered after `AddCustomApiKeyAuthentication`; the default uses `TryAddSingleton` |
| JWT endpoints return `401` after adding API keys | `AddCustomApiKeyAuthentication` set `ApiKey` as the default scheme; select schemes per endpoint |
| Keys appear in logs | Clients send the key in the query string |

## Next steps

- [JWT authentication](/guide/modules/security/jwt) covers bearer tokens, `JwtOptions` and token generation.
- [Exception handling](/guide/modules/web/exception-handling) explains how `UnAuthorizedException` and `ForbiddenException` become responses.
- [Core utilities](/guide/modules/core/utilities) describes `JwtOptions`, `OAuthOptions` and the options helpers.
- [Web](/guide/modules/web) for the endpoints that use these policies.
