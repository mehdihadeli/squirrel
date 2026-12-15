# Squirrel.Security

JWT bearer and API-key authentication for ASP.NET Core.

## Install

```bash
dotnet add package Squirrel.Security
```

## JWT

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCustomJwtAuthentication(builder.Configuration);
builder.Services.AddCustomJwtAuthorization();
```

| Method | Parameter | Purpose |
| --- | --- | --- |
| `AddCustomJwtAuthentication` | `configuration`, `configurator` (optional) | Binds `JwtOptions` and configures JWT bearer validation. Returns `AuthenticationBuilder`. |
| `AddCustomJwtAuthorization` | `claimPolicies`, `rolePolicies`, `scheme` | Registers authorization policies from claim and role lists. |

## API keys

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCustomApiKeyAuthentication();
```

Requests send the key in the `X-Api-Key` header. The registration adds the policies `OnlyCustomers`, `OnlyAdmins`, and `OnlyThirdParties`. Use `AddApiKeySupport` on an `AuthenticationBuilder` to attach the scheme to a custom pipeline.

## Configuration

`JwtOptions` is bound from the `JwtOptions` section. Environment variables use `__`, for example `JwtOptions__SecretKey`.

| Property | Default | Purpose |
| --- | --- | --- |
| `SecretKey` | `null` | Signing key. Must be set. Store it in a secret store. |
| `Issuer` | `null` | Expected token issuer. |
| `Audience` | `null` | Expected token audience. |
| `ValidIssuers` | empty | Additional accepted issuers. |
| `ValidAudiences` | empty | Additional accepted audiences. |
| `Authority` | `null` | Authority URL. |
| `Algorithm` | `null` | Signing algorithm. |
| `TokenLifeTimeSecond` | `300` | Token lifetime in seconds. |
| `ClockSkew` | `5 minutes` | Allowed clock difference. |
| `ValidateIssuer` | `true` | Validates the issuer. |
| `ValidateAudience` | `true` | Validates the audience. |
| `ValidateLifetime` | `true` | Validates expiry. |
| `ValidateIssuerSigningKey` | `true` | Validates the signing key. |
| `CheckRevokedAccessTokens` | `false` | Checks revoked access tokens. |

```json
{
  "JwtOptions": {
    "Issuer": "https://auth.example.com",
    "Audience": "orders-api",
    "TokenLifeTimeSecond": 900
  }
}
```
