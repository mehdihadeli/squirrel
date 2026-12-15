# OpenAPI

`Squirrel.OpenApi` adds OpenAPI document generation. It offers the ASP.NET Core built-in OpenAPI, Swashbuckle (Swagger UI), and AsyncAPI for message contracts.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddAspnetOpenApi(string[] versions)` | `IHostApplicationBuilder` | Generates OpenAPI documents for the listed versions. |
| `UseAspnetOpenApi()` | `WebApplication` | Maps the built-in OpenAPI endpoints. |
| `AddSwaggerOpenApi(Assembly appAssembly)` | `IHostApplicationBuilder` | Adds Swashbuckle for the application assembly. |
| `UseSwaggerOpenApi()` | `WebApplication` | Serves Swagger UI. |
| `AddAsyncApi(Type[] types)` | `IHostApplicationBuilder` | Registers AsyncAPI for the listed message types. Returns `void`. |
| `UseAsyncApi()` | `WebApplication` | Exposes the AsyncAPI document. Returns `void`. |

## Install

```bash
dotnet add package Squirrel.OpenApi
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddAspnetOpenApi(["1.0"]);
builder.AddSwaggerOpenApi(typeof(Program).Assembly);

var app = builder.Build();

app.UseAspnetOpenApi();
app.UseSwaggerOpenApi();

app.Run();
```

## Configuration

`OpenApiOptions` sets the document metadata.

| Property | Default | Notes |
| --- | --- | --- |
| `Title` | none | Document title. |
| `Description` | none | Document description. |
| `AuthorName` | none | Contact name. |
| `AuthorUrl` | none | Contact URL. |
| `AuthorEmail` | none | Contact email. |
| `LicenseName` | `MIT` | License name. |
| `LicenseUrl` | MIT license URL | License link. |
| `SecurityUIMode` | `Oauth2` | Security scheme shown in the UI. Values include `ApiKey` and `Jwt`. |

## Next steps

- [Web](/guide/modules/web) for API versioning, which the generated documents follow.
- [Aspire integrations](/guide/modules/aspire-integrations) for `MapSwaggerUI` in the Aspire app host.
