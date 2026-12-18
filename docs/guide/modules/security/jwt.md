---
title: JWT authentication
description: Configure JWT bearer authentication, role and claim policies, and token generation with Squirrel.Security and JwtOptions.
---

# JWT authentication

`Squirrel.Security` configures ASP.NET Core JWT bearer authentication from a `JwtOptions` configuration section, builds role and claim authorization policies, and provides `IJwtService` to issue HMAC-SHA256 signed tokens. Types are in `Squirrel.Security.Jwt`; the options class `JwtOptions` is in `Squirrel.Core.Security`.

## At a glance

- **Package:** `Squirrel.Security`
- **Namespaces:** `Squirrel.Security.Jwt`, `Squirrel.Core.Security`
- **Install:** `dotnet add package Squirrel.Security`
- **Registration methods:** `AddCustomJwtAuthentication(IConfiguration, Action<JwtOptions>?)`, `AddCustomJwtAuthorization(claimPolicies, rolePolicies, scheme)`
- **Key types:** `IJwtService`, `JwtService`, `GenerateTokenResult`, `ClaimPolicy`, `RolePolicy`, `ISecurityContextAccessor`, `JwtOptions`
- **Configuration section:** `JwtOptions`

## How the flow works

```mermaid
sequenceDiagram
    participant U as User
    participant L as Login endpoint
    participant J as IJwtService
    participant A as API endpoint
    participant B as JwtBearer handler
    U->>L: Credentials
    L->>J: GenerateJwtToken(userName, email, userId, roles...)
    J-->>L: GenerateTokenResult(AccessToken, ExpireAt)
    L-->>U: Access token
    U->>A: Authorization Bearer token
    A->>B: Validate issuer, audience, lifetime, signature
    B-->>A: ClaimsPrincipal
    A-->>U: Response
```

Squirrel does not ship a login endpoint or a user store. Your service verifies the credentials, then calls `IJwtService` to issue the token.

## Catalog authorization boundary

Food Delivery Catalogs illustrates a different deployment: its read and write policies require an authenticated principal with appropriate scope and permission claims, and endpoints select the corresponding policy. Its authority and authorization setup belong to that application's shared `BuildingBlocks` infrastructure. Do not copy its `OAuthOptions` into `JwtOptions` and assume the behavior is identical: this Squirrel module issues and validates HMAC-signed tokens using the options described below. If an external identity provider issues your tokens, configure validation for that provider and its signing keys separately, then apply your application's scope and permission policies. See [Security](/guide/modules/security) and the [Catalog architecture map](/guide/architecture#a-real-catalog-service).

## `JwtOptions`

`AddCustomJwtAuthentication` binds the section named after the class (`JwtOptions`).

| Property | Type | Default | Used by Squirrel.Security | Environment variable |
| --- | --- | --- | --- | --- |
| `SecretKey` | `string` | none (null) | Yes. Symmetric signing and validation key | `JwtOptions__SecretKey` |
| `Issuer` | `string?` | `null` | Yes. Valid issuer and token issuer | `JwtOptions__Issuer` |
| `Audience` | `string?` | `null` | Yes. Valid audience, and the `aud` claim when set | `JwtOptions__Audience` |
| `TokenLifeTimeSecond` | `double` | `300` | Yes. Access token lifetime; `0` is treated as 300 | `JwtOptions__TokenLifeTimeSecond` |
| `Algorithm` | `string?` | `null` | No | `JwtOptions__Algorithm` |
| `Authority` | `string?` | `null` | No | `JwtOptions__Authority` |
| `CheckRevokedAccessTokens` | `bool` | `false` | No | `JwtOptions__CheckRevokedAccessTokens` |
| `ValidateIssuer`, `ValidateAudience`, `ValidateLifetime`, `ValidateIssuerSigningKey` | `bool` | `true` | No. Validation flags are fixed to `true` in code | `JwtOptions__ValidateIssuer` and so on |
| `ClockSkew` | `TimeSpan` | 5 minutes | No. Skew is fixed to zero in code | `JwtOptions__ClockSkew` |
| `ValidAudiences`, `ValidIssuers` | `IList<string>` | empty | No | `JwtOptions__ValidAudiences__0` |

> [!NOTE]
> Only `SecretKey`, `Issuer`, `Audience` and `TokenLifeTimeSecond` change behavior in this package. The other properties exist on the shared options class but are not read by the code in `Squirrel.Security`.

Minimal configuration:

```json
{
  "JwtOptions": {
    "SecretKey": "replace-with-at-least-32-random-bytes-from-a-secret-store",
    "Issuer": "https://orders.example.com",
    "Audience": "https://orders.example.com",
    "TokenLifeTimeSecond": 900
  }
}
```

```bash
JwtOptions__SecretKey=<secret from the vault>
JwtOptions__Issuer=https://orders.example.com
JwtOptions__Audience=https://orders.example.com
JwtOptions__TokenLifeTimeSecond=900
```

> [!CAUTION]
> HMAC-SHA256 needs a key of at least 256 bits (32 bytes). Never commit the key. Load it from an environment variable, a key vault or user secrets.

> [!NOTE]
> `SecretKey` is not declared as a `required` member, so the options validator registered by `AddValidationOptions<JwtOptions>` does not reject a missing key at startup. A missing key fails later, when the bearer options are built or when a token is issued. Add your own startup check if you want a fast failure.

## Registering authentication

```csharp
using Squirrel.Security.Jwt;

var builder = WebApplication.CreateBuilder(args);

builder.AddCustomJwtAuthentication(builder.Configuration);
builder.Services.AddCustomJwtAuthorization();

var app = builder.Build();

app.UseAuthentication();
app.UseAuthorization();
```

`AddCustomJwtAuthentication` returns the `AuthenticationBuilder`, so you can chain other schemes. It does the following:

1. Clears `JwtSecurityTokenHandler.DefaultInboundClaimTypeMap` and `DefaultOutboundClaimTypeMap`, so claim names are not rewritten. Claims keep the names that are in the token.
2. Binds `JwtOptions`, applies the optional `configurator` to that instance, and registers the options with `AddValidationOptions<JwtOptions>`.
3. Registers `IJwtService` as `JwtService` (transient, `TryAdd`).
4. Adds the JWT bearer scheme with these fixed settings:

| Bearer setting | Value |
| --- | --- |
| `ValidateIssuer`, `ValidateAudience`, `ValidateLifetime`, `ValidateIssuerSigningKey` | `true` |
| `ValidIssuer`, `ValidAudience` | `JwtOptions.Issuer`, `JwtOptions.Audience` |
| Signing key | `SymmetricSecurityKey` from the UTF-8 bytes of `SecretKey` |
| `ClockSkew` | `TimeSpan.Zero` |
| `SaveToken` | `true` |
| `RequireHttpsMetadata` | `false` |
| `IncludeErrorDetails` | `true` |
| `RefreshOnIssuerKeyNotFound` | `false` |

> [!WARNING]
> `RequireHttpsMetadata` is `false` and `IncludeErrorDetails` is `true`. Both are convenient in development but expose more than needed in production. The bearer handler returns detailed validation errors in the `WWW-Authenticate` header, which can help an attacker.

> [!NOTE]
> The `configurator` callback changes only the options instance used to configure the bearer handler. `JwtService` reads `IOptions<JwtOptions>` that is bound from configuration only, so values set in the callback do not reach token generation. Set shared values in configuration so both sides agree.

### Events and exceptions

The bearer handler is configured with events that throw Squirrel exceptions so that your exception handler can turn them into responses (see [Exception handling](/guide/modules/web/exception-handling)):

| Event | Behavior |
| --- | --- |
| `OnAuthenticationFailed` with `SecurityTokenExpiredException` | Throws `UnAuthorizedException("The Token is expired.")` |
| `OnAuthenticationFailed`, any other failure | Throws `IdentityException` with status `500` and the original message |
| `OnForbidden` | Throws `ForbiddenException("You are not authorized to access this resource.")` |
| `OnChallenge` | Does nothing |

> [!WARNING]
> Any token failure other than expiry, for example a bad signature or wrong audience, becomes a `500` from `IdentityException`, not a `401`. The default problem details mapper does not map `UnAuthorizedException` or `ForbiddenException` either (see [Exceptions](/guide/modules/core/exceptions)). Register your own `IProblemDetailMapper` if you want `401` and `403` for bearer failures.

## Authorization policies

`AddCustomJwtAuthorization` extends `IServiceCollection`:

```csharp
IServiceCollection AddCustomJwtAuthorization(
    IList<ClaimPolicy>? claimPolicies = null,
    IList<RolePolicy>? rolePolicies = null,
    string scheme = JwtBearerDefaults.AuthenticationScheme)
```

- Sets the default policy to a policy for `scheme` that requires an authenticated user. Endpoints that call `RequireAuthorization()` without a policy name use it.
- For each `ClaimPolicy(name, claims)` adds a policy that requires every listed claim with the exact type and value.
- For each `RolePolicy(name, roles)` adds a policy that requires one of the listed roles (`RequireRole` accepts any).

```csharp
builder.Services.AddCustomJwtAuthorization(
    claimPolicies:
    [
        new ClaimPolicy("CanRefund", [new Claim(ClaimsType.Permission, "refund")])
    ],
    rolePolicies:
    [
        new RolePolicy("Staff", ["admin", "support"])
    ]);

app.MapPost("/orders/{id:guid}/refund", Refund).RequireAuthorization("CanRefund");
app.MapGet("/orders", ListOrders).RequireAuthorization("Staff");
```

## Issuing tokens with `IJwtService`

```csharp
GenerateTokenResult GenerateJwtToken(
    string userName,
    string email,
    string userId,
    bool? isVerified = null,
    string? fullName = null,
    string? refreshToken = null,
    IReadOnlyList<Claim>? usersClaims = null,
    IReadOnlyList<string>? rolesClaims = null,
    IReadOnlyList<string>? permissionsClaims = null);

ClaimsPrincipal? GetPrincipalFromToken(string token);
```

`GenerateTokenResult` is a record `(string AccessToken, DateTime ExpireAt)`.

The generated token contains these claims:

| Claim | Value |
| --- | --- |
| `nameid`, `sub`, `sid` | `userId` |
| `name`, `given_name` | `fullName` or empty |
| `unique_name` | `userName` |
| `email` | `email` |
| `jti` | New GUID |
| `iat` | Local time formatted as `yyyy-MM-ddTHH:mm:ssZ` |
| `refreshToken`, `ipAddress` | The refresh token (or empty) and the server's IP address |
| Role claims | One per entry in `rolesClaims`, lower-cased |
| `permission` | One per entry in `permissionsClaims`, lower-cased |
| `aud` | `JwtOptions.Audience`, when set |
| Extra | Anything in `usersClaims` |

`userName` must not be empty; otherwise the method throws `ArgumentException`. The token expires `TokenLifeTimeSecond` seconds from now (300 when the option is `0`).

```csharp
public sealed class LoginHandler(IJwtService jwt, IUserStore users)
{
    public async Task<LoginResponse> HandleAsync(LoginRequest request)
    {
        var user = await users.VerifyAsync(request.UserName, request.Password)
            ?? throw new UnAuthorizedException("Invalid credentials.");

        var token = jwt.GenerateJwtToken(
            userName: user.UserName,
            email: user.Email,
            userId: user.Id.ToString(),
            fullName: user.FullName,
            rolesClaims: [user.Role],
            permissionsClaims: user.Permissions);

        return new LoginResponse(token.AccessToken, token.ExpireAt);
    }
}
```

> [!WARNING]
> `JwtService` stores claims in a dictionary keyed by claim type. Passing two or more roles (or two or more permissions) produces duplicate keys, and building the dictionary is expected to throw an `ArgumentException`. This comes from reading `ConvertClaimsToDictionary`; it has not been confirmed by running the code. Until it is fixed, issue tokens with at most one role and one permission, or pack multiple values into a single `usersClaims` entry.

> [!NOTE]
> The token descriptor sets the token audience from `Issuer`, while the bearer handler validates `Audience`. Use the same value for `Issuer` and `Audience`, as in the samples here, to avoid a mismatch.

> [!NOTE]
> Times use `DateTime.Now` (local time), not UTC. `ExpireAt` is therefore in the server's local time zone.

### Reading an expired token

`GetPrincipalFromToken(token)` validates the signature, issuer and audience but **ignores the lifetime**, and returns the principal. Use it in a refresh flow to identify the user from an expired access token. It throws a `SecurityTokenException` for invalid tokens, and the default `JwtSecurityTokenHandler` exceptions for bad signatures.

```csharp
var principal = jwt.GetPrincipalFromToken(expiredAccessToken);
var userId = principal?.FindFirst("sub")?.Value;
```

> [!IMPORTANT]
> Never accept an expired token for normal API calls. Only use `GetPrincipalFromToken` together with a valid refresh token that you store and check yourself.

## Usage scenarios

### Single API with its own login endpoint

One service issues and validates its own tokens.

```json
{
  "JwtOptions": {
    "SecretKey": "dev-only-key-that-is-at-least-thirty-two-bytes-long",
    "Issuer": "orders-api",
    "Audience": "orders-api",
    "TokenLifeTimeSecond": 900
  }
}
```

```csharp
builder.AddCustomJwtAuthentication(builder.Configuration);
builder.Services.AddCustomJwtAuthorization();
```

Why this configuration: a 15-minute token with the same issuer and audience avoids the audience mismatch noted above. Setting the key in development settings is acceptable; in production use `JwtOptions__SecretKey`.

### Role-based access for back-office users

```csharp
builder.Services.AddCustomJwtAuthorization(
    rolePolicies: [new RolePolicy("BackOffice", ["admin", "support"])]);

app.MapGroup("/backoffice").RequireAuthorization("BackOffice");
```

Why this configuration: roles are lower-cased when tokens are issued, so policy role names must be lower case. `RequireRole` with several roles means any of them is enough.

### Fine-grained permissions with claim policies

```csharp
var token = jwt.GenerateJwtToken(
    "alice", "alice@example.com", userId,
    permissionsClaims: ["orders.refund"]);

builder.Services.AddCustomJwtAuthorization(
    claimPolicies: [new ClaimPolicy("Refund", [new Claim(ClaimsType.Permission, "orders.refund")])]);
```

Why this configuration: permissions are stored in the `permission` claim in lower case, so the policy compares against a lower-case value. Use this when roles are too coarse.

### Short-lived tokens with a refresh flow

```csharp
builder.AddCustomJwtAuthentication(
    builder.Configuration,
    options => options.TokenLifeTimeSecond = 120);
```

Why this configuration: the callback only affects the bearer configuration. To change the lifetime used when issuing tokens, set `JwtOptions__TokenLifeTimeSecond` in configuration as well; otherwise tokens keep the lifetime from the configuration (300 seconds by default).

### Another JWT scheme or identity provider

Use `AddCustomJwtAuthorization(scheme: "Partner")` with a second scheme registered on the returned `AuthenticationBuilder`:

```csharp
builder.AddCustomJwtAuthentication(builder.Configuration)
    .AddJwtBearer("Partner", options => options.Authority = "https://login.partner.example.com");

builder.Services.AddCustomJwtAuthorization(scheme: "Partner");
```

Why this configuration: the default policy and all named policies then apply to the `Partner` scheme. Calling the method twice overrides the default policy, so decide which scheme owns it.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `500` for a bad token | Non-expiry failures become `IdentityException` with status 500; map it to `401` in your problem details mapper |
| Token rejected with a valid signature | `Audience` and `Issuer` differ (see the note above) or the clock is off, because skew is zero |
| Role policy never matches | Policy role names are not lower case |
| `ArgumentException` while generating a token | More than one role or permission was passed |
| Startup works but first request fails | `SecretKey` is missing; it is not validated at startup |
| Claims have unexpected names | Default claim maps are cleared; read `sub`, `email` and `unique_name`, not the long `ClaimTypes` URIs |

## Next steps

- [Security](/guide/modules/security) covers API key authentication and the shared problem details.
- [Exceptions](/guide/modules/core/exceptions) lists `UnAuthorizedException`, `ForbiddenException` and `IdentityException`.
- [Exception handling](/guide/modules/web/exception-handling) shows how to map them to HTTP responses.
- [Configuration](/guide/configuration) explains section names and environment variables.
