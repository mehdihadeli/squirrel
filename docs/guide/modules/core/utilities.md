---
title: Utilities
description: Extension methods, type helpers, ID generators, security options, serializers, web helpers and ServiceActivator in Squirrel.Core (package Squirrel.CoreKit).
---

# Utilities

`Squirrel.Core` (NuGet package `Squirrel.CoreKit`) ships a set of small, mostly static helpers that the rest of the Squirrel modules build on: guard-clause validation, reflection and assembly scanning, options binding, a predicate builder, ID generators, a type-name registry, JWT and OAuth option classes, a PKCE generator, default JSON serializer settings, ASP.NET Core request helpers and a static service locator. This page lists each of them, what it is for and where it has sharp edges.

At a glance:

- Package: `Squirrel.CoreKit` (project `Squirrel.Core`)
- Install: `dotnet add package Squirrel.CoreKit`
- Namespaces: `Squirrel.Core.Extensions`, `Squirrel.Core.Extensions.ServiceCollectionExtensions`, `Squirrel.Core.Extensions.HostApplicationBuilderExtensions`, `Squirrel.Core.Types`, `Squirrel.Core.Types.Collections`, `Squirrel.Core.Types.Extensions`, `Squirrel.Core.Linq`, `Squirrel.Core.Reflection`, `Squirrel.Core.Threading`, `Squirrel.Core.Utils`, `Squirrel.Core.IdsGenerator`, `Squirrel.Core.Constants`, `Squirrel.Core.Security`, `Squirrel.Core.Serialization.NewtonsoftSerializer`, `Squirrel.Core.Serialization.SystemTextSerializer`, `Squirrel.Core.Web`, `Squirrel.Core.Web.Extensions`, `Squirrel.Core`
- Registration: nothing to register for the static helpers. `builder.AddCoreServices()` registers the default serializer. Options classes are bound with `AddConfigurationOptions<T>()` or `AddValidationOptions<T>()`.
- Key types: `ValidationExtensions`, `TypeExtensions`, `ConfigurationExtensions`, `PredicateBuilder`, `TypeMapper`, `TypeList`, `ReflectionUtilities`, `SnowFlakIdGenerator`, `GuidIdGenerator`, `JwtOptions`, `OAuthOptions`, `PkceGenerator`, `NewtonsoftSerializerSerializerOptions`, `SystemTextJsonSerializerOptions`, `ServiceActivator`

> [!NOTE]
> The [Core](/guide/modules/core) hub and the other Core pages use the project name `Squirrel.Core`. The `.csproj` sets `PackageId` to `Squirrel.CoreKit`, which is the id you install.

## Which helper do I need?

| I want to | Use |
| --- | --- |
| Fail fast on a null, empty or invalid argument | `ValidationExtensions` (`NotBeNull`, `NotBeEmptyOrNull`, `NotBeNegativeOrZero`, ...) |
| Bind and validate a configuration section | `AddConfigurationOptions<T>()`, `AddValidationOptions<T>()`, `BindOptions<T>()` |
| Scan assemblies for implementations of an open generic interface | `TypeExtensions`, `AssemblyExtensions`, `ReflectionUtilities` |
| Build a filter expression from strings | `PredicateBuilder` |
| Page, sort and filter any `IQueryable<T>` | `QueryableExtensions.ApplyPagingAsync` |
| Map a stable name to a CLR type for stored messages | `TypeMapper` |
| Generate a database or entity ID | `SnowFlakIdGenerator`, `GuidIdGenerator` |
| Configure JWT bearer or OpenID Connect settings | `JwtOptions`, `OAuthOptions`, `PkceGenerator` |
| Serialize with the same settings Squirrel uses | `NewtonsoftSerializerSerializerOptions`, `SystemTextJsonSerializerOptions` |
| Read query strings, headers or correlation ids in ASP.NET Core | `Squirrel.Core.Web.Extensions` |
| Resolve a service where constructor injection is not possible | `ServiceActivator` |

## Guard clauses with ValidationExtensions

`Squirrel.Core.Extensions.ValidationExtensions` provides fluent guard clauses. Each method returns its input, so a guard can sit inline in an assignment. Failures throw `Squirrel.Core.Exception.ValidationException` (see [Exceptions](/guide/modules/core/exceptions)). Every `argumentName` parameter is filled by `CallerArgumentExpression`, so the message contains the expression you wrote at the call site.

| Method | Applies to | Fails when |
| --- | --- | --- |
| `NotBeNull<T>(this T?, string? argumentName)` | any `T` | the value is `null` |
| `NotBeNull<T>(this T?, Exception exception)` | any `T` | the value is `null`; throws the exception you pass |
| `NotBeEmpty(this string)` | `string` | `Length == 0` (a `null` string throws `NullReferenceException`) |
| `NotBeEmptyOrNull(this string?)` | `string?` | `null` or empty |
| `NotBeNullOrWhiteSpace(this string?)` | `string?` | `null`, empty or white space |
| `NotBeEmpty(this Guid)` and `NotBeEmpty(this Guid?)` | `Guid`, `Guid?` | `Guid.Empty`, or `null` for the nullable overload |
| `NotBeNegativeOrZero(...)` | `int`, `long`, `decimal`, `double` and their nullable forms | value is `0` or negative, or `null` for the nullable overloads |
| `NotBeInvalidEmail(this string)` | `string` | does not match a simple email pattern |
| `NotBeInvalidPhoneNumber(this string)` | `string` | does not match the phone pattern (for example `+10----------` or `(+10)----------`) |
| `NotBeInvalidMobileNumber(this string)` | `string` | does not match the mobile pattern (10 digits after an optional country code) |
| `NotBeInvalidCurrency(this string)` | `string` | upper-cased value is not `USD` or `EUR`; returns the upper-cased value |
| `NotBeEmpty<TEnum>(this TEnum)` | `Enum` | the value is not defined in the enum |
| `NotBeEmptyOrNull<TEnum>(this TEnum?)` | `Enum` | `null` or not defined in the enum |
| `NotBeEmpty(this DateTime)` | `DateTime` | equals `DateTime.MinValue`; returns `void` |

```csharp
using Squirrel.Core.Extensions;

namespace Orders.Domain;

public sealed class Customer
{
    public Guid Id { get; }
    public string Email { get; }
    public string Currency { get; }

    private Customer(Guid id, string email, string currency)
    {
        Id = id.NotBeEmpty();
        Email = email.NotBeEmptyOrNull().NotBeInvalidEmail();
        Currency = currency.NotBeInvalidCurrency();
    }

    public static Customer Create(Guid id, string email, string currency) => new(id, email, currency);
}
```

> [!WARNING]
> The currency allow-list is hard coded to `USD` and `EUR`, and the email and phone patterns are intentionally simple. Use them for quick guards. For real business validation use the [Validation](/guide/modules/validation) module.

## Reflection and assembly scanning

Squirrel registers handlers, events and DB executors by scanning assemblies. The helpers below are public so you can build the same kind of scanning in your own modules.

### AssemblyExtensions

| Method | Behavior |
| --- | --- |
| `GetReferencingAssemblies(this Assembly)` | Loads every assembly referenced by the given assembly (with `Assembly.Load`) and returns them plus the assembly itself. Despite the name it returns the assemblies the given assembly references, not the ones that reference it. |
| `GetLoadableTypes(this Assembly)` | Returns `assembly.GetTypes()`, or the types that did load when a `ReflectionTypeLoadException` occurs. Entries may be `null` in other failure modes, so filter before use. |

`AddCoreServices()` calls `Assembly.GetCallingAssembly().GetReferencingAssemblies()` and passes the result to its event, message and DB executor scanners. Call `AddCoreServices()` from your composition root assembly so the scan covers your handlers.

### TypeExtensions

`Squirrel.Core.Extensions.TypeExtensions` is a large set of `Type` helpers. The groups that matter for application code:

| Group | Members |
| --- | --- |
| Open generic discovery | `GetAllInterfacesImplementingOpenGenericInterface`, `GetAllTypesImplementingOpenGenericInterface` (overloads for assemblies, one assembly, or a list of types), `GetAllTypesImplementingInterface`, `FindInterfacesThatClose` |
| Type tests | `IsAssignableTo` (open generic aware), `IsAssignableToGenericType`, `IsDerivativeOf`, `CanBeCastTo`, `CouldCloseTo`, `IsConcrete`, `IsNonAbstractClass(bool publicOnly)`, `IsOpenGeneric`, `IsDictionary`, `IsAssignableFromGenericList`, `IsEvent` |
| Namespace and attributes | `IsInNamespace` (sub-namespaces count), `IsInExactNamespace`, `HasAttribute`, `HasAttribute<T>(predicate)`, `FindPropertiesWithAttribute`, `GetModuleName` |
| Nullable and enum handling | `IsNullableType`, `UnwrapNullableType`, `MakeNullable`, `UnwrapEnumType` |
| Invocation | `InvokeMethod`, `InvokeMethodAsync`, `InvokeGenericMethod`, `InvokeGenericMethodAsync` (static methods, found by name and argument types), `CompileMethodInvocation<TResult>` |
| Names | `PrettyPrint` (cached; `Dictionary<,>` style names with generic arguments), `GetCacheKey` (same as `PrettyPrint`) |
| Aggregates | `HasAggregateApplyMethod`, `GetAggregateApplyMethods<TDomainEvent>` (finds non-public `Apply(event)` methods and compiles them to delegates) |
| Other | `GetBaseTypes`, `GetTypeInheritanceChainTo`, `CreateInstanceFromType<T>`, `FindProperty` (dotted path), `GetExtensionMethods`, `AddImplementationsAsTransient` |

`AddImplementationsAsTransient(openInterfaces, services, assemblies, addIfAlreadyExists)` is the engine behind handler registration. Pass `false` for command and query handlers so that only one handler is registered per request type. Pass `true` for event handlers so every handler is added.

```csharp
using System.Reflection;
using Squirrel.Core.Extensions;

namespace Orders.Infrastructure;

public static class HandlerScan
{
    public static IEnumerable<Type> FindValidators(params Assembly[] assemblies)
    {
        return typeof(IValidatorMarker<>)
            .GetAllTypesImplementingOpenGenericInterface(assemblies)
            .Where(t => t.IsNonAbstractClass(publicOnly: true))
            .Where(t => t.IsInNamespace("Orders.Application"));
    }
}

public interface IValidatorMarker<T>;
```

> [!WARNING]
> `InvokeMethod`, `InvokeGenericMethod` and their variants look methods up by the runtime types of the arguments and return `null` when nothing matches. They use `dynamic`, so a mismatch surfaces late. `GetExtensionMethods` loads every type of every assembly in the current `AppDomain` and is expensive. Do not call it on a hot path.

### ReflectionUtilities

`Squirrel.Core.Reflection.ReflectionUtilities` is a static class with these members:

| Member | Purpose |
| --- | --- |
| `CreateGenericType(Type, Type[], params object?[])` and `CreateGenericType<TGenericType>(Type[], params object?[])` | Close an open generic type and create an instance. |
| `GetAllTypesImplementingInterface<TInterface>(params Assembly[])` | Concrete classes implementing the interface. Scans the `AppDomain` when no assembly is passed. |
| `GetPropertyName<T>(Expression<Func<T, object>>)` and `GetPropertyNames<T>(...)` | Property names from lambda expressions. Throws for non-member expressions. |
| `GetTypeFromAnyReferencingAssembly(string)` | Type by full name or simple name among the entry assembly's references. |
| `GetFirstMatchingTypeFromCurrentDomainAssemblies(string)` | Type by full name or simple name in all loaded assemblies. |
| `CompileMethodInvocation<TResult>(MethodInfo)` | Compiles a method into a delegate of type `TResult` (for example `Action<TAggregate, TEvent>`). |
| `GetApplicationPartAssemblies(Assembly)` | Assemblies named by `ApplicationPartAttribute` whose name starts with the same root namespace. |
| `GetBinDirectoryAssemblies()` | Loads every `*.dll` in `AppDomain.CurrentDomain.BaseDirectory`. |

## Options binding

Three helpers cover configuration binding. Squirrel modules use them for their own options classes, and you can use them for yours.

| Method | Namespace | Behavior |
| --- | --- | --- |
| `IConfiguration.BindOptions<TOptions>(string section, Action<TOptions>? configurator = null)` | `Squirrel.Core.Extensions` | Creates `new TOptions()`, binds the section onto it (so property initializers act as defaults), runs the optional configurator and returns the instance. `TOptions` needs a public parameterless constructor. |
| `IConfiguration.BindOptions<TOptions>(Action<TOptions>? configurator = null)` | `Squirrel.Core.Extensions` | Same, using `typeof(TOptions).Name` as the section name. |
| `IServiceCollection.AddConfigurationOptions<T>(string? key = null, Action<T>? configurator = null)` | `Squirrel.Core.Extensions.ServiceCollectionExtensions` | Calls `AddOptions<T>().BindConfiguration(key ?? typeof(T).Name)`, applies the configurator and registers `T` itself as a singleton resolved from `IOptions<T>.Value`. |
| `IServiceCollection.AddValidationOptions<T>(string? key = null, Action<T>? configurator = null, Func<T, bool>? validator = null)` | `Squirrel.Core.Extensions.ServiceCollectionExtensions` | Same as above plus `Validate(validator)`. The default validator is `RequiredConfigurationValidator.Validate`. |

`RequiredConfigurationValidator.Validate<T>` checks public instance properties declared with the C# `required` modifier and throws `Exception("Required property 'X' was null")` for the first one that is `null`. It never returns `false`. Properties without `required` are not checked, even when they are non-nullable.

```csharp
using Squirrel.Core.Extensions.ServiceCollectionExtensions;

namespace Orders.Api;

public sealed class OrdersOptions
{
    public required string ConnectionName { get; set; }
    public int PageSize { get; set; } = 50;
}

public static class OrdersRegistration
{
    public static IServiceCollection AddOrdersOptions(this IServiceCollection services)
    {
        // Section "OrdersOptions"; ConnectionName is enforced because it is `required`.
        return services.AddValidationOptions<OrdersOptions>(
            configurator: o => o.PageSize = Math.Min(o.PageSize, 200));
    }
}
```

> [!IMPORTANT]
> Validation runs when the options value is first resolved, not at host start, unless you also call `ValidateOnStart()` on the options builder yourself. `AddValidationOptions` does not return the builder, so register the options with the standard `AddOptions<T>()` API when you need `ValidateOnStart()`.

### Host builder helpers

| Method | Behavior |
| --- | --- |
| `IHostApplicationBuilder.TryAddHealthCheck(HealthCheckRegistration)` | Adds the registration once per name. |
| `IHostApplicationBuilder.TryAddHealthCheck(string name, Action<IHealthChecksBuilder>)` | Runs the action only the first time the name is seen (tracked in `builder.Properties` under `HealthChecks.{name}`). Prevents duplicate registration when two modules add the same check. |
| `GetLaunchProfileName()`, `IsHttpLaunchProfile()`, `IsHttpsLaunchProfile()` | Read `DOTNET_LAUNCH_PROFILE` and compare with `ProfileConstants.HttpProfile` (`http`) or `HttpsProfile` (`https`). |

Other extension helpers in this namespace: `ClaimsPrincipal.GetClaimValue(string type)` (uses `FindFirst(type)!.Value`, so it throws when the claim is absent), `ServiceTypeSelectorExtensions.AsClosedTypeOf` (a Scrutor selector that registers a type against the closed forms of an open generic interface), and `IServiceProvider.ValidateDependencies(IServiceCollection, params Assembly[])`, which resolves every registered service whose service type lives in the scanned assemblies and throws with the failing type name. It is a good startup or integration-test check.

## Paging, sorting and filtering IQueryable

`Squirrel.Core.Extensions.QueryableExtensions` applies a `Squirrel.Abstractions.Core.Paging.IPageRequest` to any `IQueryable<T>` using Sieve (`ISieveProcessor`, registered by `AddCoreServices()` as `ApplicationSieveProcessor`).

| Method | Returns | Notes |
| --- | --- | --- |
| `ApplyPagingAsync<TEntity, TSortKey>(pageRequest, sieveProcessor, sortExpression = null, predicate = null, cancellationToken)` | `Task<IPageList<TEntity>>` | Filters with the predicate, sorts, then applies Sieve filters, sorts and page. |
| `ApplyPagingAsync<TEntity, TResult, TSortKey>(pageRequest, sieveProcessor, projectionFunc, sortExpression, predicate = null, cancellationToken)` | `Task<IPageList<TResult>>` | Same, with a projection applied after paging. |
| `Project<TEntity, TResult, TSortKey>(projectionFunc, sortExpression = null, predicate = null)` | `IQueryable<TResult>` | Predicate, sort and projection without paging. |

The page request supplies `PageNumber`, `PageSize`, `Filters` and `SortOrder` using Sieve syntax. The result is `PageList<T>.Create(items, pageNumber, pageSize, total)`.

> [!WARNING]
> `sortExpression` always sorts in descending order (`OrderByDescending`). The methods run `Count()` and `ToList()` synchronously, return an already completed `Task`, and ignore `cancellationToken`. For a very large table, prefer the repository and query handler patterns in [Commands and queries](/guide/modules/core/commands-and-queries).

## PredicateBuilder

`Squirrel.Core.Linq.PredicateBuilder` builds `Expression<Func<T, bool>>` values from text, which is useful for simple dynamic filters on EF Core or any LINQ provider.

| Member | Behavior |
| --- | --- |
| `Build<T>(string propertyName, string comparison, string value)` | Resolves a dotted property path (`Customer.Address.City`) and builds a comparison. The value is converted to the property type (enums, `Guid`, numbers; an empty string becomes `null` for a nullable comparison). |
| `And<T>(this Expression<Func<T, bool>> a, Expression<Func<T, bool>> b)` | Combines with `Expression.And` and rebinds the parameter. |
| `Or<T>(...)` | Same with `Expression.Or`. |

Supported `comparison` values: `==`, `!=`, `>`, `>=`, `<`, `<=`, `Contains`, `StartsWith`, `EndsWith` and `In` (the value is split on commas). Anything else throws `NotSupportedException`.

```csharp
using Squirrel.Core.Linq;

namespace Orders.Application;

public static class OrderFilters
{
    public static IQueryable<Order> Filter(IQueryable<Order> orders, string status, string customerPrefix)
    {
        var predicate = PredicateBuilder
            .Build<Order>("Status", "==", status)
            .And(PredicateBuilder.Build<Order>("CustomerName", "StartsWith", customerPrefix));

        return orders.Where(predicate);
    }
}
```

> [!CAUTION]
> `PredicateBuilder` turns caller-supplied strings into member access. Validate `propertyName` against an allow-list before passing user input to it, otherwise a client can filter on properties you did not intend to expose.

## TypeMapper: stable names for types

`Squirrel.Core.Types.TypeMapper` is a static registry that maps names to CLR types and back. Squirrel uses it when it stores or transmits a type name (event types in event stores, message envelope types) and must turn the name back into a type on read.

| Member | Behavior |
| --- | --- |
| `AddShortTypeName(Type)` | Registers `type.Name`; returns it. |
| `AddShortTypeName(Type, string typeName)` | Registers a custom name. Throws `ArgumentException` when the name is already mapped to a different type. |
| `AddFullTypeName(Type)` | Registers `type.FullName`; returns it. |
| `GetType(string)` | Looks the name up in the registry, then falls back to scanning loaded assemblies for a type whose `FullName` or `Name` matches. Throws when nothing is found. |
| `GetAllTypeNames(Type)` | All names registered for the type. |

```csharp
using Squirrel.Core.Types;

// Keep the stored name stable even if the class is renamed or moved.
TypeMapper.AddShortTypeName(typeof(OrderPlaced), "order-placed");

var type = TypeMapper.GetType("order-placed");
```

> [!NOTE]
> The registry uses plain `Dictionary` instances without locking. Register custom names during startup, before concurrent use.

Related collection type: `Squirrel.Core.Types.Collections.TypeList<TBaseType>` (and `TypeList` for `object`) is a list of `Type` values that rejects types not assignable to `TBaseType`. It offers `Add<T>()`, `TryAdd<T>()`, `Contains<T>()` and `Remove<T>()` on top of the `IList<Type>` members (`ITypeList` lives in `Squirrel.Abstractions.Types`).

## Type extensions

`Squirrel.Core.Types.Extensions` holds small value-level helpers.

| Class | Members |
| --- | --- |
| `StringExtensions` | `ConvertTo<T>(this string)` and `ConvertTo<T>(this object)` (uses `TypeDescriptor`, returns `default` when the conversion is not supported), `IsValidJson` (object or array, parsed with Newtonsoft), `GetDeterministicHashCode` (stable across processes, unlike `string.GetHashCode`) |
| `DateTimeExtensions` | `ToUnixTimeSecond`, `ToUnixTimeMilliseconds`, `ToDateTime(this long? unixTime)` (local time; uses the current time when `null`) |
| `DictionaryExtensions` | `TryAdd`, `AddOrReplace` on `IDictionary<TKey, TValue>`; `Get` and `Get<TValue>` on `IDictionary<string, object?>` (returns `null` or `default` for a missing key) |
| `EnumExtensions` | `GetAttribute<T>(this Enum)` and `ToName(this Enum)` (the `[Description]` text, or `ToString()`) |
| `ObjectExtensions` | `GetQueryString` (non-null public properties as `a=1&b=2`, URL encoded), instance `InvokeMethod`, `InvokeMethodAsync`, `InvokeGenericMethod`, `InvokeGenericMethodAsync`, `InvokeMethodWithoutResultAsync` |

> [!WARNING]
> `ObjectExtensions.IsPrimitiveType(this object)` calls `obj.GetType().IsPrimitiveType()`. Because `Type` is also an `object`, that call binds back to the same method, and the only `Type` overload (`TypeExtensions.IsPrimitive`) is private. Do not rely on `IsPrimitiveType`. Use `type.IsPrimitive || type == typeof(string)` instead.

## Threading

`Squirrel.Core.Threading.NoSynchronizationContextScope.Enter()` clears `SynchronizationContext.Current` and returns a disposable struct that restores the previous context. Use it around blocking calls on a thread that has a synchronization context, to avoid deadlocks.

```csharp
using Squirrel.Core.Threading;

using (NoSynchronizationContextScope.Enter())
{
    var result = SomeAsyncApi().GetAwaiter().GetResult();
}
```

Squirrel uses it in the EventStoreDB subscription worker. ASP.NET Core has no synchronization context, so you rarely need it in web code.

## Utils and constants

| Type | Members |
| --- | --- |
| `Squirrel.Core.Utils.IpUtilities` | `GetIpAddress()` returns the first IPv4 address of the host, or an empty string. |
| `Squirrel.Core.Constants.ProfileConstants` | `HttpProfile` = `http`, `HttpsProfile` = `https`. |
| `Squirrel.Core.Constants.MessagingConstants` | `PrimaryExchangePostfix` = `.primary_exchange`. |
| `Squirrel.Core.Constants.Protocols` | Kebab-case strings: `Http`, `Https`, `HttpOrHttps` (`https+http`), `Tcp`, `OtlpGrpc`, `OtlpHttp`, `Grpc`. |
| `Squirrel.Core.Constants.AspireResources` | Kebab-case resource names (`Redis`, `Postgres`, `MongoDb`, `Jaeger`, `Zipkin`, `Prometheus`, `Loki`, `Tempo`, `OpenTelemetryCollector`, `Grafana`, `ElasticSearch`, `Kibana`, `EventStore`, `Rabbitmq`, `AspireDashboard`, plus `Azure.ApplicationInsights` and `Azure.AzurePostgres`). The class also contains a `ReactFoodDelivery` entry that comes from a sample application. Use these names consistently between your Aspire app host and your services, see [Aspire integrations](/guide/modules/aspire-integrations). |

## ID generators

Both generators implement `Squirrel.Abstractions.Core.IIdGenerator<TId>` (a single `TId New()` method).

| Class | `TId` | Behavior |
| --- | --- | --- |
| `Squirrel.Core.IdsGenerator.SnowFlakIdGenerator` | `long` | Snowflake-style IDs from the `IdGen` library: 45 bits timestamp, 2 bits generator id, 16 bits sequence, epoch 17 January 2022 (local time). Static `NewId()` is also available. |
| `Squirrel.Core.IdsGenerator.GuidIdGenerator` | `Guid` | `Guid.NewGuid()`. |

> [!NOTE]
> `SnowFlakIdGenerator` picks its generator id (0 to 3) at random once per process. With two bits there are only four values, so two instances of a service can collide on the generator id. If you run more than a handful of instances that write IDs to the same table, use `GuidIdGenerator` or assign unique generator ids yourself. The EF Core ID interceptor in [Persistence](/guide/modules/core/persistence) uses `SnowFlakIdGenerator.NewId()`.

`IIdGenerator<T>` is not registered by `AddCoreServices()`. Register the generator you want:

```csharp
builder.Services.AddSingleton<IIdGenerator<long>, SnowFlakIdGenerator>();
```

## Security options and PKCE

`Squirrel.Core.Security` contains configuration classes and one helper. They hold no logic of their own. The [Security](/guide/modules/security) module (JWT) and the [OpenAPI](/guide/modules/openapi) module (OAuth security scheme) read them.

### JwtOptions

Section name: `JwtOptions`. The Security module binds it with `BindOptions<JwtOptions>()` and `AddValidationOptions<JwtOptions>()`.

| Property | Type | Default | Purpose | Environment variable |
| --- | --- | --- | --- | --- |
| `Algorithm` | `string?` | `null` | Signing algorithm name. | `JwtOptions__Algorithm` |
| `Authority` | `string?` | `null` | Issuer authority URL for metadata discovery. | `JwtOptions__Authority` |
| `Issuer` | `string?` | `null` | Expected `iss` value. | `JwtOptions__Issuer` |
| `SecretKey` | `string` | `null!` | Symmetric signing key. Not declared `required`, so the default validator does not reject a missing key. | `JwtOptions__SecretKey` |
| `Audience` | `string?` | `null` | Expected `aud` value. | `JwtOptions__Audience` |
| `TokenLifeTimeSecond` | `double` | `300` | Lifetime of issued tokens in seconds. | `JwtOptions__TokenLifeTimeSecond` |
| `CheckRevokedAccessTokens` | `bool` | `false` | Ask the application to reject revoked tokens. | `JwtOptions__CheckRevokedAccessTokens` |
| `ValidateIssuer` | `bool` | `true` | Validate `iss`. | `JwtOptions__ValidateIssuer` |
| `ValidateAudience` | `bool` | `true` | Validate `aud`. | `JwtOptions__ValidateAudience` |
| `ValidateLifetime` | `bool` | `true` | Validate expiry and not-before. | `JwtOptions__ValidateLifetime` |
| `ValidateIssuerSigningKey` | `bool` | `true` | Validate the signing key. | `JwtOptions__ValidateIssuerSigningKey` |
| `ClockSkew` | `TimeSpan` | 5 minutes | Allowed clock difference. | `JwtOptions__ClockSkew` (for example `00:05:00`) |
| `ValidAudiences` | `IList<string>` | empty | Additional accepted audiences. | `JwtOptions__ValidAudiences__0` |
| `ValidIssuers` | `IList<string>` | empty | Additional accepted issuers. | `JwtOptions__ValidIssuers__0` |

### OAuthOptions

Section name: `OAuthOptions`.

| Property | Type | Default | Purpose | Environment variable |
| --- | --- | --- | --- | --- |
| `CookieName` | `string` | `null!` | Name of the session cookie. | `OAuthOptions__CookieName` |
| `ClientId` | `string` | `null!` | OAuth client id. | `OAuthOptions__ClientId` |
| `ClientSecret` | `string` | `null!` | OAuth client secret. Keep it out of `appsettings.json`. | `OAuthOptions__ClientSecret` |
| `ResponseType` | `string?` | `null` | For example `code`. | `OAuthOptions__ResponseType` |
| `ResponseMode` | `string?` | `null` | For example `query`. | `OAuthOptions__ResponseMode` |
| `GetClaimsFromUserInfoEndpoint` | `bool` | `false` | Fetch extra claims from the user info endpoint. | `OAuthOptions__GetClaimsFromUserInfoEndpoint` |
| `MapInboundClaims` | `bool` | `false` | Map inbound claim names to .NET claim types. | `OAuthOptions__MapInboundClaims` |
| `SaveTokens` | `bool` | `true` | Store tokens in the authentication properties. | `OAuthOptions__SaveTokens` |
| `Scopes` | `IList<string>` | empty | Requested scopes. | `OAuthOptions__Scopes__0` |
| `OpenApiScopes` | `IList<string>` | empty | Scopes shown in the OpenAPI security scheme. | `OAuthOptions__OpenApiScopes__0` |
| `Authority` | `string` | `null!` | Identity provider authority URL. | `OAuthOptions__Authority` |
| `Audience` | `string` | `null!` | Expected audience. | `OAuthOptions__Audience` |
| `SessionCookieLifetimeMinutes` | `int` | `60` | Session cookie lifetime. | `OAuthOptions__SessionCookieLifetimeMinutes` |
| `ClockSkew` | `TimeSpan` | 5 minutes | Allowed clock difference. | `OAuthOptions__ClockSkew` |
| `ValidAudiences`, `ValidIssuers` | `IList<string>` | empty | Additional accepted values. | `OAuthOptions__ValidAudiences__0`, `OAuthOptions__ValidIssuers__0` |
| `ValidateIssuer`, `ValidateAudience`, `ValidateLifetime` | `bool` | `true` | Token validation toggles. | `OAuthOptions__ValidateIssuer`, `OAuthOptions__ValidateAudience`, `OAuthOptions__ValidateLifetime` |

`ClaimsType` provides claim type constants: `ipAddress`, `refreshToken`, `role`, `permission`, `scope`, `custom_access`, `type`.

### PkceGenerator

`PkceGenerator.Generate(int length = 64)` creates a PKCE (Proof Key for Code Exchange) pair for the OAuth authorization code flow. It fills random bytes with `RandomNumberGenerator`, encodes them as Base64Url, truncates to `length` to build the code verifier, then computes the code challenge as the Base64Url SHA-256 of the verifier. It returns `PkceCodes(CodeVerifier, CodeChallenge)`. `length` must be between 43 and 128 (RFC 7636), otherwise `ArgumentOutOfRangeException` is thrown.

```csharp
using Squirrel.Core.Security;

var pkce = PkceGenerator.Generate();

// Send pkce.CodeChallenge with code_challenge_method=S256 in the authorize request.
// Keep pkce.CodeVerifier (session or cookie) and send it when you exchange the code.
```

## Serialization

`AddCoreServices()` registers two transient services: `ISerializer` implemented by `NewtonsoftObjectSerializer` and `IMessageSerializer` implemented by `NewtonsoftMessageSerializer`, both with `NewtonsoftSerializerSerializerOptions.DefaultSerializerSettings`. Both report `ContentType` as `application/json`.

| Type | Purpose |
| --- | --- |
| `NewtonsoftObjectSerializer(JsonSerializerSettings)` | `ISerializer`: `Serialize(object)`, `Deserialize<T>(string)`, `Deserialize(string, Type?)`. |
| `NewtonsoftMessageSerializer(JsonSerializerSettings)` | `IMessageSerializer`: serializes and deserializes `MessageEnvelope<T>` (see [Messaging](/guide/modules/core/messaging)). |
| `NewtonsoftSerializerSerializerOptions` | `DefaultSerializerSettings` (static, shared) and `CreateDefaultSerializerSettings(bool camelCase = true, bool indented = false)`. |
| `DateOnlyConverter` | Newtonsoft converter for `DateOnly`, format `yyyy-MM-dd`. |
| `SystemTextJsonSerializerOptions` | `DefaultSerializerOptions` (static, shared) and `CreateDefaultSerializerOptions(bool camelCase = true, bool indented = false)`. |
| `JsonDateOnlyConverter` | System.Text.Json converter for `DateOnly`, written as `yyyy-MM-dd`. |

Default Newtonsoft settings: camel-case naming (optional), a contract resolver that writes to properties with private setters, `ConstructorHandling.AllowNonPublicDefaultConstructor` (private parameterless constructors work for aggregates and value objects), `ReferenceLoopHandling.Ignore` and the `DateOnly` converter.

Default System.Text.Json options: `IncludeFields = true`, `PropertyNameCaseInsensitive = true`, `ReferenceHandler.IgnoreCycles`, optional camel case and indentation, and the `DateOnly` converter.

> [!NOTE]
> The serializer registration method is internal to `Squirrel.Core`, so `AddCoreServices()` cannot take a configuration delegate. To change settings, register your own `ISerializer` and `IMessageSerializer` after `AddCoreServices()`, or use the [Serialization](/guide/modules/serialization) module.

## Web extensions

`Squirrel.Core.Web` contains helpers for ASP.NET Core code. The Core package references `Microsoft.AspNetCore.HeaderPropagation`, which the header helpers use.

### Environments and host environment checks

`Squirrel.Core.Web.Environments` defines the names `Development`, `Staging`, `Production`, `Test`, `Aspire`, `Docker` and `DependencyTest`. `HostEnvironmentExtensions` adds `IsTest()`, `IsAspireRun()`, `IsDependencyTest()`, `IsDocker()` and `IsBuild()` to `IHostEnvironment`. `IsBuild()` is true for the `Build` environment or when the entry assembly is `GetDocument.Insider` (build-time OpenAPI document generation), which lets you skip infrastructure that is unavailable during that step.

### Query strings and headers

`IQueryCollection` and `IHeaderDictionary` both get typed readers.

| Method | Behavior |
| --- | --- |
| `All<T>(key)` | Every value converted with `Convert.ChangeType`. Values that fail conversion are skipped. |
| `Get<T>(key, default, ParameterPick option = First)` | The first (or last, with `ParameterPick.Last`) value, or the default. |
| `GetCollection<T>(key, default)` (query only) | Builds a `List<TItem>` from repeated parameters. Each value is parsed as JSON when it looks like JSON, otherwise converted. `T` must be a generic collection type. |

```csharp
using Squirrel.Core.Web.Extensions;

app.MapGet("/orders", (HttpContext http) =>
{
    var page = http.Request.Query.Get("page", 1);
    var statuses = http.Request.Query.GetCollection<List<string>>("status", []);
    var tenant = http.Request.Headers.Get<string>("x-tenant-id");

    return Results.Ok(new { page, statuses, tenant });
});
```

### Correlation and message headers

`HeaderPropagationStoreExtensions` reads and writes the message headers listed in `Squirrel.Core.Messages.MessageHeaders` on a `HeaderPropagationValues` instance: `AddCorrelationId` / `GetCorrelationId`, `AddCausationId` / `GetCausationId`, `AddMessageId` / `GetMessageId`, `AddMessageType` / `GetMessageType`, `AddMessageName` / `GetMessageName`, `AddCreatedUnixTime` / `GetCreatedUnixTime`. The `Add*` methods do nothing when the store has no `Headers` or the header already exists. `AddMessageName` checks for an existing correlation-id header, not a name header, so the name is added only when no correlation id has been set yet.

### HTTP client helpers

| Method | Behavior |
| --- | --- |
| `HttpClient.PostAsJsonAsync<TRequest, TResponse>(uri, request, ct)` and `PutAsJsonAsync<...>` | Send JSON and read the JSON response body as `TResponse?`. The response status is not checked. |
| `HttpResponseMessage.EnsureSuccessStatusCodeWithDetailAsync()` | On failure throws `HttpRequestException` whose message is the response body and whose `StatusCode` is set. |
| `IHostApplicationLifetime.WaitForAppStartup(CancellationToken)` | Completes with `true` when the application has started, or `false` when the token is cancelled first. Use it in a hosted service that needs the server addresses. |
| `IEndpointRouteBuilder.MapQuery(pattern, RequestDelegate)` | Maps an endpoint for the HTTP `QUERY` method (a safe method with a request body). |

> [!NOTE]
> `MapQuery` has a second overload that takes `Func<DbLoggerCategory.Query, IResult>`. That signature is not usable for request handling. Use the `RequestDelegate` overload.

## ServiceActivator

`Squirrel.Core.ServiceActivator` is a static service locator for the rare places where constructor injection is not available, such as an EF Core value converter or a static helper. It keeps one static `IServiceProvider`.

| Member | Behavior |
| --- | --- |
| `Configure(IServiceProvider)` | Stores the provider. Call it once at startup. |
| `GetScope(IServiceProvider? = null)` | Creates a scope from the given or stored provider; returns `null` when none is available. |
| `GetService<T>()`, `GetRequiredService<T>()`, `GetServices<T>()` | Typed lookups on the stored provider. |
| `GetService(Type)`, `GetRequiredServices(Type)`, `GetServices(Type)` | Untyped lookups. |

```csharp
var app = builder.Build();

ServiceActivator.Configure(app.Services);

app.Run();
```

> [!IMPORTANT]
> Nothing in Squirrel calls `ServiceActivator.Configure`. If you use it, call it yourself after building the host. Lookups on the root provider cannot resolve scoped services correctly. Create a scope with `GetScope()` and resolve from `scope.ServiceProvider`. Prefer constructor injection wherever you can, because the service locator hides dependencies and makes code harder to test.

## Usage scenarios

### Local development with defaults

Use this when you only want the helpers Squirrel registers for you and need no extra configuration.

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddCoreServices();
builder.Services.AddSingleton<IIdGenerator<Guid>, GuidIdGenerator>();

var app = builder.Build();
app.Run();
```

Why this configuration: `AddCoreServices()` already registers the Newtonsoft serializers and the other Core services, and `GuidIdGenerator` needs no coordination between processes. Nothing else is required.

### JWT-protected API with environment-based secrets

Use this when a service validates bearer tokens and you want the signing key to come from the environment, not from source control.

```json
{
  "JwtOptions": {
    "Issuer": "https://auth.example.com",
    "Audience": "orders-api",
    "TokenLifeTimeSecond": 900,
    "ValidateLifetime": true,
    "ClockSkew": "00:01:00",
    "ValidAudiences": [ "orders-api", "orders-admin" ]
  }
}
```

```bash
JwtOptions__SecretKey=change-me-to-a-long-random-value
JwtOptions__TokenLifeTimeSecond=900
JwtOptions__ClockSkew=00:01:00
JwtOptions__ValidAudiences__0=orders-api
JwtOptions__ValidAudiences__1=orders-admin
```

Why this configuration: the secret stays out of `appsettings.json`, a 15 minute token and a one minute clock skew shorten the window of a leaked token, and the extra audience supports an admin client. Because `SecretKey` is not `required`, add your own check (or a custom `validator` passed to `AddValidationOptions<JwtOptions>`) if a missing key must stop startup.

### OpenID Connect sign-in with PKCE

Use this for a browser-facing host that signs users in through an identity provider using the authorization code flow.

```json
{
  "OAuthOptions": {
    "Authority": "https://login.example.com",
    "Audience": "orders-web",
    "ClientId": "orders-web",
    "CookieName": "orders.session",
    "ResponseType": "code",
    "Scopes": [ "openid", "profile", "orders.read" ],
    "OpenApiScopes": [ "orders.read" ],
    "SaveTokens": true,
    "SessionCookieLifetimeMinutes": 30,
    "GetClaimsFromUserInfoEndpoint": true
  }
}
```

```bash
OAuthOptions__ClientSecret=from-your-secret-store
OAuthOptions__Scopes__0=openid
OAuthOptions__Scopes__1=profile
OAuthOptions__Scopes__2=orders.read
```

```csharp
var pkce = PkceGenerator.Generate(length: 96);
```

Why this configuration: a shorter session cookie limits how long a browser stays signed in, `GetClaimsFromUserInfoEndpoint` keeps tokens small, and PKCE protects the code exchange when the client cannot keep a secret. Keep `ClientSecret` in a secret store.

### Search endpoint with dynamic filters and paging

Use this when clients send a property name, an operator and a value, and you page the results with Sieve.

```csharp
app.MapGet("/orders/search", async (
    string field, string op, string value, int page, int size,
    OrdersDbContext db, ISieveProcessor sieve, CancellationToken ct) =>
{
    // Allow-list the fields clients may filter on.
    string[] allowed = ["Status", "CustomerName", "Total"];
    if (!allowed.Contains(field))
        return Results.BadRequest("Unsupported field.");

    var predicate = PredicateBuilder.Build<Order>(field, op, value);

    var pageRequest = new PageRequest { PageNumber = page, PageSize = size };
    var result = await db.Orders.AsNoTracking()
        .ApplyPagingAsync(pageRequest, sieve, o => o.CreatedAt, predicate, ct);

    return Results.Ok(result);
});
```

Why this configuration: `PredicateBuilder` covers the one dynamic condition, Sieve covers paging and extra sorts, and the allow-list stops callers from probing arbitrary properties. The newest orders come first because the sort expression is applied in descending order.

### Compact JSON for a custom integration

Use this when you must produce JSON in a different shape from the Squirrel default, for example PascalCase and indented output for a partner API, without changing the global serializer.

```csharp
var settings = NewtonsoftSerializerSerializerOptions.CreateDefaultSerializerSettings(
    camelCase: false,
    indented: true);

ISerializer serializer = new NewtonsoftObjectSerializer(settings);
var json = serializer.Serialize(new { OrderId = Guid.NewGuid(), Total = 42.5m });

var stjOptions = SystemTextJsonSerializerOptions.CreateDefaultSerializerOptions(camelCase: false);
```

Why this configuration: `CreateDefaultSerializerSettings` builds a fresh settings object each time, so you do not modify the shared `DefaultSerializerSettings` that the registered serializers use. Both default option sets keep the `DateOnly` converter and tolerate private setters or cyclic references.

### Static code that needs a service

Use this for a legacy static helper that cannot take dependencies in its constructor.

```csharp
var app = builder.Build();
ServiceActivator.Configure(app.Services);

public static class AuditHelper
{
    public static void Write(string message)
    {
        using var scope = ServiceActivator.GetScope();
        var logger = scope!.ServiceProvider.GetRequiredService<ILogger<AuditHelper>>();
        logger.LogInformation("{Message}", message);
    }
}
```

Why this configuration: creating a scope for every call avoids resolving scoped services from the root provider. Treat this as a bridge and migrate to injected services when you can.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `ValidationException` with the text of a call-site expression | A guard clause failed. The message uses `CallerArgumentExpression`, so it names the expression you passed. |
| `Type map for 'X' wasn't found!` | `TypeMapper.GetType` found no registered name and no loaded type with that name. Register the name at startup or make sure the assembly is loaded. |
| `TypeName 'X' is already mapped to type Y` | Two different types registered the same short name. Use `AddFullTypeName` or pass a unique custom name. |
| `ArgumentOutOfRangeException` from `PkceGenerator.Generate` | `length` is outside 43 to 128. |
| `NotSupportedException: Invalid comparison operator` | `PredicateBuilder` received an operator outside its list. |
| A required option is missing but the app starts | The property is not declared `required`, or validation has not run yet. Resolve the options or use `ValidateOnStart()`. |
| `NullReferenceException` in `ServiceActivator` calls | `Configure` was never called. |
| `NullReferenceException` from `GetClaimValue` | The claim is not present. Use `principal.FindFirst(type)?.Value` when it is optional. |

## Next steps

- [Core hub](/guide/modules/core) for the full list of Core pages and the registration overview.
- [Exceptions](/guide/modules/core/exceptions) for the exceptions thrown by the guard clauses.
- [Messaging](/guide/modules/core/messaging) for the message envelope and headers used by the serializers and header helpers.
- [Security](/guide/modules/security) for the JWT services that consume `JwtOptions`.
