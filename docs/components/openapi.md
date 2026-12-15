# Squirrel.OpenApi

OpenAPI, Swagger, and AsyncAPI registration helpers for ASP.NET Core.

## Install

```bash
dotnet add package Squirrel.OpenApi
```

## Register

Swagger UI:

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddSwaggerOpenApi(typeof(Program).Assembly);

var app = builder.Build();
app.UseSwaggerOpenApi();
```

ASP.NET native OpenAPI:

```csharp
builder.AddAspnetOpenApi(["v1"]);

var app = builder.Build();
app.UseAspnetOpenApi();
```

AsyncAPI for event contracts (Development only):

```csharp
builder.AddAsyncApi([typeof(OrderPlaced)]);

var app = builder.Build();
app.UseAsyncApi();
```

| Method | Parameter | Purpose |
| --- | --- | --- |
| `AddSwaggerOpenApi` | `Assembly` | Assembly scanned for endpoints. XML comments are included when the assembly XML file exists. |
| `AddAspnetOpenApi` | `string[] versions` | API versions to publish documents for. |
| `AddAsyncApi` | `Type[]` | Message types included in the AsyncAPI document. |

Swagger UI with `SecurityUIMode` set to `Oauth2` uses the `OAuthOptions` from `Squirrel.Security`.

## Configuration

`OpenApiOptions` is bound from the `OpenApiOptions` section. Environment variables use `__`, for example `OpenApiOptions__Title`.

| Property | Default | Purpose |
| --- | --- | --- |
| `Title` | none | Document title. |
| `Description` | none | Document description. |
| `AuthorName` | `null` | Contact name. |
| `AuthorUrl` | `null` | Contact URL. |
| `AuthorEmail` | `null` | Contact email. |
| `LicenseName` | `MIT` | License name. |
| `LicenseUrl` | none | License URL. |
| `SecurityUIMode` | `Oauth2` | Security scheme shown in the UI: `ApiKey`, `Jwt`, or `Oauth2`. |

```json
{
  "OpenApiOptions": {
    "Title": "Orders API",
    "SecurityUIMode": "Jwt"
  }
}
```
