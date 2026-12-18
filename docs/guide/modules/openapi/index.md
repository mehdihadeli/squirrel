---
title: OpenAPI
description: API documentation for Squirrel services. Built-in ASP.NET Core OpenAPI with Scalar and Swagger UI, a Swashbuckle alternative, versioned documents, security schemes and AsyncAPI for message contracts.
---

# OpenAPI

`Squirrel.OpenApi` generates machine-readable API documentation for a Squirrel service and serves interactive UIs for it. It ships two interchangeable generators for HTTP APIs (the built-in ASP.NET Core OpenAPI and Swashbuckle) and one generator for message contracts (AsyncAPI through Saunter). All of them follow the API versions defined in `Squirrel.Web`, so every version gets its own document.

## At a glance

- **Package:** `Squirrel.OpenApi`
- **Namespaces:** `Squirrel.OpenApi`, `Squirrel.OpenApi.AspnetOpenApi.Extensions`, `Squirrel.OpenApi.Swashbuckle.Extensions`, `Squirrel.OpenApi.AsyncApi`
- **Install:** `dotnet add package Squirrel.OpenApi`
- **Registration:** `builder.AddAspnetOpenApi(versions)` or `builder.AddSwaggerOpenApi(assembly)`, then `app.UseAspnetOpenApi()` or `app.UseSwaggerOpenApi()`. Optional: `builder.AddAsyncApi(types)` and `app.UseAsyncApi()`.
- **Key types:** `OpenApiOptions`, `SecurityUIMode`, the transformers under `AspnetOpenApi/Transformers`, the filters under `Swashbuckle`
- **Configuration sections:** `OpenApiOptions` (document metadata), `OAuthOptions` (scopes and authority, from `Squirrel.Core`)
- **Underlying libraries:** `Microsoft.AspNetCore.OpenApi`, `Swashbuckle.AspNetCore`, `Scalar.AspNetCore`, `Asp.Versioning.Mvc.ApiExplorer`, `Saunter`

## Concepts

### OpenAPI and AsyncAPI

| Spec | Describes | Squirrel generator | Output |
| --- | --- | --- | --- |
| OpenAPI | HTTP endpoints: routes, parameters, request and response bodies, security | Built-in ASP.NET Core OpenAPI, or Swashbuckle | `/openapi/{version}.json` and a UI |
| AsyncAPI | Messaging contracts: channels, published and subscribed messages | Saunter | `asyncapi/asyncapi.json` and `asyncapi/ui/index.html` |

OpenAPI answers "what can I call over HTTP". AsyncAPI answers "which events does this service publish or consume". In a modular, event-driven system you usually want both.

### Two HTTP generators, pick one

```mermaid
flowchart TD
    A[Squirrel.OpenApi] --> B[Built-in generator]
    A --> C[Swashbuckle generator]
    B --> B1["AddAspnetOpenApi(versions)"]
    B --> B2["UseAspnetOpenApi()"]
    C --> C1["AddSwaggerOpenApi(assembly)"]
    C --> C2["UseSwaggerOpenApi()"]
    B2 --> U[Swagger UI + Scalar]
    C2 --> U
```

| | Built-in (`AddAspnetOpenApi`) | Swashbuckle (`AddSwaggerOpenApi`) |
| --- | --- | --- |
| Generator | `Microsoft.AspNetCore.OpenApi` document and operation transformers | `Swashbuckle.AspNetCore.SwaggerGen` with operation and schema filters |
| Documents | One per version string you pass in | One per discovered API version (`IApiVersionDescriptionProvider`) |
| Security schemes | `SecuritySchemeDocumentTransformer` | `AddSecurityDefinition` |
| XML comments and annotations | Not used | Included when `{Assembly}.xml` exists; `[SwaggerOperation]` annotations enabled |
| Needs the application assembly | No | Yes (to find the XML documentation file) |

> [!IMPORTANT]
> Use one generator per service. Both `UseAspnetOpenApi` and `UseSwaggerOpenApi` map `GET /`, so calling both throws an ambiguous endpoint error at request time. Both also register Swagger UI and Scalar at the same routes.

## Install and register

```bash
dotnet add package Squirrel.OpenApi
```

### Built-in generator (recommended default)

```csharp
using Squirrel.OpenApi.AspnetOpenApi.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddAspnetOpenApi(["v1"]);

var app = builder.Build();

app.UseAspnetOpenApi();

app.Run();
```

### Swashbuckle generator

```csharp
using Squirrel.OpenApi.Swashbuckle.Extensions;

var builder = WebApplication.CreateBuilder(args);

builder.AddSwaggerOpenApi(typeof(Program).Assembly);

var app = builder.Build();

app.UseSwaggerOpenApi();

app.Run();
```

> [!IMPORTANT]
> Both generators need API versioning registered by `Squirrel.Web`. `ConfigureSwaggerGenVersioningOptions` and the transformers take `IApiVersionDescriptionProvider` from the container. Register versioning before you call the OpenAPI extensions. See [Web module](/guide/modules/web).

### Registration reference

| Method | Target | Purpose |
| --- | --- | --- |
| `AddAspnetOpenApi(string[] versions)` | `IHostApplicationBuilder` | Registers `OpenApiOptions` and one built-in OpenAPI document per version string, each with seven transformers. |
| `UseAspnetOpenApi()` | `WebApplication` | Maps `GET /`; in Development maps `/openapi/{documentName}.json`, Swagger UI and Scalar. |
| `AddSwaggerOpenApi(Assembly appAssembly)` | `IHostApplicationBuilder` | Registers `OpenApiOptions`, Swashbuckle generation, filters, XML comments and a security definition. |
| `UseSwaggerOpenApi()` | `WebApplication` | Maps `GET /`; in Development enables Swagger JSON, Swagger UI and Scalar. |
| `AddAsyncApi(Type[] types)` | `IHostApplicationBuilder` | Registers Saunter schema generation using the assemblies of the given marker types. Returns `void`. |
| `UseAsyncApi()` | `WebApplication` | In Development maps the AsyncAPI document and UI. Returns `void`. |

### Where documentation is served

| Resource | Path | Available when |
| --- | --- | --- |
| Liveness text | `GET /` returns `"{ApplicationName} is started."` | Every environment (excluded from the OpenAPI description) |
| OpenAPI JSON | `/openapi/{documentName}.json` (built-in generator) | `Development` only |
| Swagger UI | `/swagger` (default Swashbuckle UI route) with one entry per API version | `Development` only |
| Scalar | `/scalar/{documentName}` (default Scalar route) | `Development` only |
| AsyncAPI JSON | `/asyncapi/asyncapi.json` | `Development` only |
| AsyncAPI UI | `/asyncapi/ui/index.html` | `Development` only |

> [!WARNING]
> Documentation endpoints are deliberately not mapped outside Development: the code returns early unless `app.Environment.IsDevelopment()`. If you need the spec in production (for a gateway or client generation), export it at build time (see [Generating the spec at build time](#generating-the-spec-at-build-time)) or add your own `MapOpenApi()` behind authorization.

## Configuration: `OpenApiOptions`

`OpenApiOptions` is registered with `AddConfigurationOptions<OpenApiOptions>()`, so it binds from the configuration section named `OpenApiOptions` and is also injectable as a plain `OpenApiOptions` singleton.

| Property | Type | Default | Effect |
| --- | --- | --- | --- |
| `Title` | `string?` | none | Document title (`info.title`). |
| `Description` | `string?` | none | Text placed at the start of `info.description`. Deprecation and sunset notes are appended. |
| `AuthorName` | `string?` | none | `info.contact.name`. |
| `AuthorUrl` | `Uri?` | none | `info.contact.url`. |
| `AuthorEmail` | `string?` | none | `info.contact.email`. |
| `LicenseName` | `string` | `MIT` | `info.license.name`. |
| `LicenseUrl` | `Uri` | `https://opensource.org/licenses/MIT` | `info.license.url`. |
| `SecurityUIMode` | `SecurityUIMode` | `Oauth2` | Which security scheme the UI offers: `Oauth2`, `ApiKey` or `Jwt`. |
| `IsOpenApiBuild` (static) | `bool` | derived | `true` when the environment variable `OpenApiBuild` equals `true`. |

```json
{
  "OpenApiOptions": {
    "Title": "Catalog API",
    "Description": "Product catalog and pricing.",
    "AuthorName": "Platform Team",
    "AuthorUrl": "https://example.com/team",
    "AuthorEmail": "platform@example.com",
    "LicenseName": "Proprietary",
    "LicenseUrl": "https://example.com/license",
    "SecurityUIMode": "Jwt"
  }
}
```

Environment variable form (double underscore separates levels):

```bash
OpenApiOptions__Title="Catalog API"
OpenApiOptions__SecurityUIMode=Jwt
OpenApiOptions__AuthorEmail=platform@example.com
```

### `SecurityUIMode` values

| Value | Scheme registered | Name | Use it for |
| --- | --- | --- | --- |
| `Oauth2` | OAuth2 with Implicit and Authorization Code flows. URLs are `{Authority}/connect/authorize` and `{Authority}/connect/token`. | `OAuth` (`OAuthDefaults.DisplayName`) | An OpenID Connect provider such as Duende IdentityServer or Keycloak that uses the `/connect/*` paths. |
| `ApiKey` | API key in the `X-API-KEY` header. | `ApiKey` | Service-to-service or partner access with static keys. |
| `Jwt` | HTTP bearer scheme with format `JWT`. | `Bearer` | You already have a token and just want to paste it into the UI. |

For `Oauth2` the scopes come from `OAuthOptions`:

| `OAuthOptions` property | Used for |
| --- | --- |
| `Authority` | Base URL for the authorize and token endpoints. |
| `OpenApiScopes` | Scopes listed in the UI. Each shows as `Access to {scope}`. |
| `Scopes` | Scopes placed on the operation security requirement by `AuthorizationChecksTransformers`. |

```json
{
  "OAuthOptions": {
    "Authority": "https://identity.example.com",
    "OpenApiScopes": ["catalog.read", "catalog.write"],
    "Scopes": ["catalog.read"]
  }
}
```

```bash
OAuthOptions__Authority=https://identity.example.com
OAuthOptions__OpenApiScopes__0=catalog.read
OAuthOptions__OpenApiScopes__1=catalog.write
```

## What the built-in generator adds

`AddAspnetOpenApi` registers these transformers for every document:

| Transformer | Type | What it does |
| --- | --- | --- |
| `OpenApiVersioningDocumentTransformer` | Document | Fills `info` (title, version, description, contact, license) for the document that matches the API version group name. Documents with no matching version are left alone. |
| `AuthorizationChecksTransformers` | Operation | For endpoints with `IAuthorizeData` (for example `[Authorize]` or `RequireAuthorization()`), adds `401` and `403` responses and a security requirement carrying `OAuthOptions.Scopes`. |
| `OperationDeprecatedStatusTransformers` | Operation | Marks the operation deprecated when its API version is deprecated. |
| `SecuritySchemeDocumentTransformer` | Document | Adds the scheme chosen by `SecurityUIMode` to `components.securitySchemes`. |
| `OpenApiDefaultValuesOperationTransformer` | Operation | Removes content types that an endpoint does not produce, copies parameter descriptions and default values from the API explorer, and marks required parameters. |
| `SchemaNullableFalseTransformers` | Schema | Sets `nullable: false` for properties that are not in the `required` list. |
| `EnumSchemaTransformer` | Schema | Renders enums as strings (`type: string` plus the names) instead of integers. |

`CorrelationIdHeaderOperationTransformer` exists in the package but `AddAspnetOpenApi` does not register it. If you want the header on every operation with the built-in generator, add it yourself:

```csharp
builder.Services.AddOpenApi("v1", options =>
{
    options.AddOperationTransformer<CorrelationIdHeaderOperationTransformer>();
});
```

The transformer's header name comes from `MessageHeaders.CorrelationId`, which is `correlation-id`. The Swashbuckle filter uses `X-Correlation-ID`. The two generators therefore document different header names. Use whichever one your `Squirrel.Web` correlation middleware reads.

## What the Swashbuckle generator adds

| Setting or filter | Effect |
| --- | --- |
| `AddEndpointsApiExplorer()` | Needed for minimal APIs. Harmless for controllers. |
| `ConfigureSwaggerGenVersioningOptions` | Registers one Swagger document per API version, with title, contact, license and a description that includes deprecation and sunset notes. Runs before `AddSwaggerGen` configuration. |
| `CustomSchemaIds(type => type.FullName)` | Schema ids use full type names, which avoids collisions between types with the same simple name in different modules. |
| `CustomOperationIds` | The operation id is the handler method name. |
| `CorrelationIdHeaderOperationFilter` | Adds an optional `X-Correlation-ID` header parameter to every operation. |
| `SwaggerDefaultValuesOperationFilter` | Applies default values and descriptions from the API explorer. |
| `EnumSchemaFilter` | Enums as strings. |
| `EnableAnnotations()` | Honors `Swashbuckle.AspNetCore.Annotations` attributes. |
| XML comments | Included when `{AppAssemblyName}.xml` exists in `AppContext.BaseDirectory`. Enable `GenerateDocumentationFile` in the project. |
| Security definition | One of `OAuth`, `ApiKey`, `Bearer` according to `SecurityUIMode`. |

> [!NOTE]
> The Swashbuckle path adds a security definition but no operation-level security requirement (there is no equivalent of `AuthorizationChecksTransformers`). The UI shows an Authorize button, but operations are not individually marked as locked. Add an `IOperationFilter` of your own if you need that.

### Verify the Swashbuckle UI URLs

`UseSwaggerOpenApi` calls `app.UseSwagger()` with default options, which serves documents at `/swagger/{documentName}/swagger.json`. The Swagger UI and Scalar endpoints it registers point to `/openapi/{group}.json`. Unless you configure the Swagger route template to match, those URLs return 404 with this generator. This is unverified against a running app, so check it first. The built-in generator does not have this problem, because `MapOpenApi()` serves `/openapi/{documentName}.json`.

## API versions and descriptions

Both generators call `BuildDescription` on each `ApiVersionDescription`. It builds the document description from `OpenApiOptions.Description` and adds:

- ` This API version has been deprecated.` when the version is deprecated.
- ` The API will be sunset on {date}.` when a sunset policy has a date.
- An HTML list of `text/html` sunset policy links.
- An `Additional Information` heading at the end.

Because the description contains HTML, render it in a UI that supports it (Swagger UI and Scalar do).

For the built-in generator, the strings you pass to `AddAspnetOpenApi` are document names and must equal the API version group names produced by the versioning setup (for example `v1`, `v2`). `OpenApiVersioningDocumentTransformer` finds the version by `GroupName == DocumentName`. A name that matches nothing produces a document without the version metadata.

## AsyncAPI

AsyncAPI documents the messages a service publishes and consumes. `AddAsyncApi` uses Saunter.

```csharp
using Squirrel.OpenApi.AsyncApi;

builder.AddAspnetOpenApi(["v1"]);          // or AddSwaggerOpenApi, registers OpenApiOptions
builder.AddAsyncApi([typeof(OrderPlacedIntegrationEvent)]);

var app = builder.Build();

app.UseAspnetOpenApi();
app.UseAsyncApi();
```

| Aspect | Behavior |
| --- | --- |
| Marker types | `AssemblyMarkerTypes` is set to the types you pass. Saunter scans their assemblies for `[AsyncApi]` classes and the channel attributes inside. |
| Metadata | Title, description, license and contact come from `OpenApiOptions`. |
| Version | Taken from the API version descriptions. When versioning is not registered, `1.0` is used. |
| Endpoints | `asyncapi/asyncapi.json` and `asyncapi/ui/index.html`, Development only. |

Mark message classes with Saunter attributes:

```csharp
using Saunter.Attributes;

[AsyncApi]
public class OrderEvents
{
    [Channel("orders.placed")]
    [PublishOperation(typeof(OrderPlacedIntegrationEvent), Summary = "Published when an order is placed")]
    public void OrderPlaced() { }
}
```

> [!WARNING]
> Two points from reading the source. First, `AddAsyncApi` builds a temporary service provider inside the options callback to read `OpenApiOptions`, so `AddAspnetOpenApi` or `AddSwaggerOpenApi` must be called before it, or the required `OpenApiOptions` service is missing. Second, the loop sets `options.AsyncApi` once per API version, so with several versions only the last one is kept.

## Generating the spec at build time

`OpenApiOptions.IsOpenApiBuild` returns `true` when the environment variable `OpenApiBuild` equals `true`. Use it to skip work that cannot run during a build-time document export, such as connecting to a database or a broker:

```csharp
if (!OpenApiOptions.IsOpenApiBuild)
{
    builder.AddCatalogPersistence(); // your own registration that needs a live database
}
```

Then run the export with the environment variable set. Document export at build time needs a tool such as the `Microsoft.Extensions.ApiDescription.Server` package, which this repository does not reference; add it to your host project if you want this:

```bash
OpenApiBuild=true dotnet build -c Release
```

On Windows PowerShell use `$env:OpenApiBuild = "true"; dotnet build -c Release`.

## Usage scenarios

### 1. Single-version API with Scalar and OAuth2 (default setup)

The most common internal service: one version, an identity provider, Scalar as the UI.

```csharp
builder.AddAspnetOpenApi(["v1"]);
// ...
app.UseAspnetOpenApi();
```

```json
{
  "OpenApiOptions": { "Title": "Orders API", "Description": "Order management." },
  "OAuthOptions": {
    "Authority": "https://identity.example.com",
    "OpenApiScopes": ["orders.read", "orders.write"],
    "Scopes": ["orders.read"]
  }
}
```

Why this configuration: the default `SecurityUIMode.Oauth2` gives developers a login flow in the UI, and `AuthorizationChecksTransformers` marks protected endpoints with `401` and `403`.

### 2. Multiple versions with a deprecation notice

```csharp
builder.AddAspnetOpenApi(["v1", "v2"]);
```

Declare `v1` as deprecated in the API versioning setup with a sunset policy. The generated `v1` document then reads "This API version has been deprecated. The API will be sunset on ...", and its operations are marked `deprecated: true` by `OperationDeprecatedStatusTransformers`.

Why this configuration: consumers see the deprecation in the UI and in generated clients, with no manual editing of the description.

### 3. Bearer token during local development

```bash
OpenApiOptions__SecurityUIMode=Jwt
```

Why this configuration: when you run without a local identity provider you can still call protected endpoints by pasting a token. Pair it with the dev token flow in [JWT](/guide/modules/security/jwt).

### 4. Partner API with API keys

```bash
OpenApiOptions__SecurityUIMode=ApiKey
OpenApiOptions__Title="Partner API"
```

The UI then offers an `X-API-KEY` header input. Remember that this setting only changes the documentation. Enforcement still comes from your authentication handler.

### 5. Swashbuckle with XML comments

```xml
<PropertyGroup>
  <GenerateDocumentationFile>true</GenerateDocumentationFile>
  <NoWarn>$(NoWarn);1591</NoWarn>
</PropertyGroup>
```

```csharp
builder.AddSwaggerOpenApi(typeof(Program).Assembly);
```

Why this configuration: `AddSwaggerOpenApi` includes `{AssemblyName}.xml` when it exists, so `<summary>` comments become operation descriptions. See [Verify the Swashbuckle UI URLs](#verify-the-swashbuckle-ui-urls) before relying on the UI routes.

### 6. Event catalog for an event-driven module

```csharp
builder.AddAspnetOpenApi(["v1"]);
builder.AddAsyncApi([typeof(OrdersModule), typeof(BillingModule)]);

app.UseAspnetOpenApi();
app.UseAsyncApi();
```

Why this configuration: HTTP contracts and integration events are documented side by side. Pass a marker type from each module assembly that contains `[AsyncApi]` classes. See [Messaging](/guide/modules/core/messaging) for the events you would document.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Ambiguous endpoint match on `/` | Both `UseAspnetOpenApi` and `UseSwaggerOpenApi` were called. Use one. |
| No documentation endpoints | The environment is not `Development`. |
| Missing version metadata in a built-in document | The document name passed to `AddAspnetOpenApi` does not match an API version group name. |
| Startup error resolving `IApiVersionDescriptionProvider` | API versioning is not registered. See the [Web module](/guide/modules/web). |
| `OpenApiOptions` missing when calling `AddAsyncApi` | Call `AddAspnetOpenApi` or `AddSwaggerOpenApi` first. |
| Swagger UI shows a failed fetch (Swashbuckle path) | UI points to `/openapi/{group}.json` while `UseSwagger` serves `/swagger/{group}/swagger.json`. |
| Enum values appear as numbers | Both generators render enums as strings. A custom schema transformer or converter may override this. |
| OAuth lock icon does not match the scheme | The operation security requirement references the scheme id `oauth2`, while the scheme is registered as `OAuth`. If Authorize in the UI does not apply to operations, align the names with your own transformer. |

## Next steps

- [Web module](/guide/modules/web) for API versioning, which the generated documents follow.
- [Security](/guide/modules/security) for the `OAuthOptions` that feed the security schemes.
- [Aspire integrations](/guide/modules/aspire-integrations) for `MapSwaggerUI` in the Aspire app host.
- [Messaging](/guide/modules/core/messaging) for the integration events AsyncAPI documents.
