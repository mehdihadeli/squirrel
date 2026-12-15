# Squirrel.Persistence.EfCore.Postgres

`Squirrel.Persistence.EfCore.Postgres` registers an Entity Framework Core `DbContext` on PostgreSQL, with snake_case naming, save-changes interceptors for concurrency, audit, soft delete, and domain events, and a connection retry policy.

Use this package when you want:

- A PostgreSQL-backed `DbContext` that follows the Squirrel persistence conventions.
- Automatic audit fields, soft delete, optimistic concurrency, and domain event dispatch on `SaveChanges`.
- Connection strings from Aspire or from `PostgresOptions`.

## What gets registered

`AddPostgresDbContext<TDbContext>` registers these services:

| Service | Lifetime | Purpose |
| --- | --- | --- |
| `TDbContext` | Scoped (EF Core) | Your context, configured with `UseNpgsql` and the Squirrel interceptors. |
| `PostgresOptions` | Options | Bound from configuration and validated on startup. |
| Save-changes interceptors | Part of the context | Concurrency, audit, soft delete, and domain events. |

`TDbContext` must implement both `IDbFacadeResolver` and `IDomainEventContext`. Registration fails at compile time if it does not.

## Install

```bash
dotnet add package Squirrel.Persistence.EfCore.Postgres
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddPostgresDbContext<AppDbContext>(
    connectionStringName: "postgres",
    migrationAssembly: typeof(AppDbContext).Assembly,
    assembliesToScan: typeof(AppDbContext).Assembly
);
```

Parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `connectionStringName` | `null` | Name of a connection string to use, for example one injected by Aspire. |
| `migrationAssembly` | `null` | Assembly that contains EF Core migrations. Passed to `UseNpgsql`. |
| `action` | `null` | Extra host configuration, invoked with the `IHostApplicationBuilder`. |
| `dbContextBuilder` | `null` | Extra `DbContextOptionsBuilder` configuration. |
| `configurator` | `null` | Extra `PostgresOptions` configuration, applied after binding. |
| `assembliesToScan` | none | Assemblies scanned for event handlers and related registrations. |

### How the connection string is chosen

| Case | Behavior |
| --- | --- |
| `connectionStringName` is set and a connection string with that name exists | Uses that connection string. Aspire owns the connection, health check, and instrumentation. |
| Otherwise | Uses `PostgresOptions:ConnectionString`. Throws `InvalidOperationException` if it is null. |

## Save-changes interceptors

Each `SaveChanges` call runs these interceptors on the context:

| Interceptor | Effect |
| --- | --- |
| Concurrency | Applies optimistic concurrency checks to entities that implement the concurrency contract. |
| Audit | Sets audit fields (created and modified metadata) on tracked entities. |
| Soft delete | Converts deletes of soft-deletable entities into updates that set the deleted state. |
| Domain events | Collects domain events raised by entities and dispatches them after the save. |

The context also uses snake_case table and column names.

## Configuration

Options bind from the `PostgresOptions` section. Each setting can also be set with an environment variable, using `__` between levels.

| Setting | Environment variable | Default | Used by registration |
| --- | --- | --- | --- |
| `PostgresOptions:ConnectionString` | `PostgresOptions__ConnectionString` | none | Yes, when no named connection string is used. |
| `PostgresOptions:UseInMemory` | `PostgresOptions__UseInMemory` | `false` | No. The option is declared but not read by `AddPostgresDbContext`. |
| `PostgresOptions:MigrationAssembly` | `PostgresOptions__MigrationAssembly` | none | No. Pass the `migrationAssembly` parameter instead. |

Example `appsettings.json`:

```json
{
  "PostgresOptions": {
    "ConnectionString": "Host=localhost;Port=5432;Database=app;Username=app;Password=secret"
  }
}
```

::: warning Secrets
Store the connection string with a password in an environment variable or a secret store, not in `appsettings.json` committed to source control.
:::

## Retry

The Npgsql connection uses a retry policy with 5 attempts and a 10 second delay limit for transient failures.

## Next steps

- [Core](/guide/modules/core): shared domain model and the event context base types.
- [Aspire integrations](/guide/modules/aspire-integrations): how Aspire supplies the named connection string.
- [Packages](/guide/packages): the full list of Squirrel packages.
