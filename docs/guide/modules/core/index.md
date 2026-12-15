# Core

`Squirrel.Core` is the runtime foundation. It provides the command bus, query bus, domain events, messaging, the default serializer, and the database executors that the other modules build on.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddCoreServices()` | `IHostApplicationBuilder` | Registers the full core stack. Call this once in your host. |
| `AddCommandBus()` | `IServiceCollection` | Registers only the command bus. |
| `AddInMemoryEventStore()` | `IServiceCollection` | Registers an in-memory event store, useful for tests and local development. |

`AddCoreServices()` registers the Sieve processor, the default serializer, the command and query buses, events and messages (scanned from the referencing assemblies), database executors, and a null mediator.

## Install

```bash
dotnet add package Squirrel.Core
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();

var app = builder.Build();
app.Run();
```

## Configuration

Core binds two options classes from configuration. Each section name matches the class name.

| Section | Property | Default | Notes |
| --- | --- | --- | --- |
| `MessagingOptions` | `OutboxEnabled` | `true` | Enables the transactional outbox for messages. |
| `JwtOptions` | `SecretKey` | none | Required signing key. |
| `JwtOptions` | `Algorithm`, `Authority`, `Issuer`, `Audience` | none | Token validation values. |
| `JwtOptions` | `TokenLifeTimeSecond` | `300` | Token lifetime in seconds. |
| `OAuthOptions` | `CookieName`, `ClientId`, `ClientSecret` | none | Required OAuth client values. |
| `OAuthOptions` | `SaveTokens` | `true` | Stores tokens in the authentication properties. |

Environment variables use `__` at each nesting level, for example `JwtOptions__SecretKey`.

## Next steps

- [Abstractions](/guide/modules/abstractions) describes the contracts used here.
- [Web](/guide/modules/web) exposes the commands and queries over HTTP.
- [Security](/guide/modules/security) adds API key authentication.
- [Caching](/guide/modules/caching) adds query caching on top of the query bus.
