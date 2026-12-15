# Squirrel.Persistence.EfCore.Postgres

EF Core PostgreSQL persistence with repositories, a unit of work, migrations, snake_case naming, and interceptors.

## Install

```bash
dotnet add package Squirrel.Persistence.EfCore.Postgres
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddPostgresDbContext<AppDbContext>(
    connectionStringName: "catalogdb",
    migrationAssembly: typeof(AppDbContext).Assembly,
    assembliesToScan: typeof(OrderRepository).Assembly);
```

`AddPostgresDbContext` takes these parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `connectionStringName` | none | Aspire connection string name. When blank, `PostgresOptions:ConnectionString` is used. |
| `migrationAssembly` | `null` | Assembly that contains EF Core migrations. |
| `action` | `null` | Extra work on the host builder before the DbContext is registered. |
| `dbContextBuilder` | `null` | Configures `DbContextOptionsBuilder`. |
| `configurator` | `null` | Overrides `PostgresOptions` after binding. |
| `assembliesToScan` | none | Assemblies scanned for repositories. |

`TDbContext` must derive from `DbContext` and implement `IDbFacadeResolver` and `IDomainEventContext`.

The registration sets the `Npgsql.EnableLegacyTimestampBehavior` switch, enables snake_case naming, retries failed connections (5 retries, 10 seconds apart), and adds audit, concurrency, and soft-delete interceptors.

## Migrations

```csharp
builder.AddMigration<AppDbContext>();
builder.AddMigration<AppDbContext, CatalogSeeder>();
```

`AddMigration<TContext>` applies migrations at startup. The `TDbSeeder` overload also runs a database seeder afterward.

## Configuration

`PostgresOptions` is bound from the `PostgresOptions` section. Environment variables use `__`, for example `PostgresOptions__ConnectionString`.

| Property | Default | Purpose |
| --- | --- | --- |
| `ConnectionString` | none | PostgreSQL connection string, used when the named connection string is not set. |
| `MigrationAssembly` | `null` | Migration assembly, as an alternative to the parameter. |
| `UseInMemory` | `false` | Defined but not read by the package. |

```json
{
  "PostgresOptions": {
    "ConnectionString": "Host=localhost;Database=catalog;Username=postgres;Password=postgres"
  }
}
```
