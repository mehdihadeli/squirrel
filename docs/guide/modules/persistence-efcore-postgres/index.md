---
title: EF Core with PostgreSQL
description: Register an Entity Framework Core DbContext on PostgreSQL with Squirrel. Connection string resolution, options, retry, migrations and seeding, design-time factory, Dapper and SqlKata helpers, plus known gaps.
---

# EF Core with PostgreSQL

`Squirrel.Persistence.EfCore.Postgres` wires a `DbContext` to PostgreSQL through Npgsql, with snake_case naming, strongly typed ID converters, a retry policy, repository and unit-of-work scanning, an Aspire-aware connection string and a hosted worker that migrates and seeds the database at startup.

## At a glance

- **Package:** `Squirrel.Persistence.EfCore.Postgres`
- **Namespace:** `Squirrel.Persistence.EfCore.Postgres`
- **Install:** `dotnet add package Squirrel.Persistence.EfCore.Postgres`
- **Registration:** `builder.AddPostgresDbContext<TDbContext>(...)`, `builder.AddMigration<TContext>(...)`
- **Options:** `PostgresOptions` (section `PostgresOptions`)
- **Key types:** `PostgresOptions`, `MigrationSeedWorker<TContext>`, `NpgsqlConnectionFactory`, `DbContextDesignFactoryBase<TDbContext>`, `SqlKataExtensions`
- **Depends on:** `Squirrel.Core`, Npgsql EF Core provider, `EFCore.NamingConventions`, Dapper, SqlKata, `Aspire.Npgsql.EntityFrameworkCore.PostgreSQL`
- **Related:** [Core persistence](/guide/modules/core/persistence), [Aspire integrations](/guide/modules/aspire-integrations)

## How it fits

```mermaid
flowchart LR
    H[Command handler] --> UoW[IEfUnitOfWork]
    UoW --> Ctx[TDbContext<br/>EfDbContextBase]
    Repo[IRepository] --> Ctx
    Ctx -->|UseNpgsql + snake_case| PG[(PostgreSQL)]
    Mig[MigrationSeedWorker] -->|MigrateAsync + seed| Ctx
    Dap[IConnectionFactory + Dapper] -->|read side| PG
```

The context base class, repositories, unit of work and interceptors live in `Squirrel.Core` and are described in [Core persistence](/guide/modules/core/persistence). This package registers a context on Npgsql and wires those pieces.

## AddPostgresDbContext

```csharp
public static IHostApplicationBuilder AddPostgresDbContext<TDbContext>(
    this IHostApplicationBuilder builder,
    string? connectionStringName,
    Assembly? migrationAssembly = null,
    Action<IHostApplicationBuilder>? action = null,
    Action<DbContextOptionsBuilder>? dbContextBuilder = null,
    Action<PostgresOptions>? configurator = null,
    params Assembly[] assembliesToScan)
    where TDbContext : DbContext, IDbFacadeResolver, IDomainEventContext
```

| Parameter | Purpose |
| --- | --- |
| `connectionStringName` | Name under `ConnectionStrings` (for example the one Aspire injects). Required argument, but can be `null`. |
| `migrationAssembly` | Assembly that holds migrations. Falls back to `PostgresOptions.MigrationAssembly`, then to the assembly of `TDbContext`. |
| `action` | Runs on the builder after registration, for extra setup. |
| `dbContextBuilder` | Runs last on the `DbContextOptionsBuilder`, so it can override anything. |
| `configurator` | Mutates `PostgresOptions` after binding. |
| `assembliesToScan` | Assemblies scanned for `IRepository<,>` and `IEfUnitOfWork<>` implementations. When empty, the calling assembly is scanned. |

`TDbContext` must derive from `DbContext` and implement `IDbFacadeResolver` and `IDomainEventContext`. Deriving from `EfDbContextBase` does that.

### What it does

1. Sets the switch `Npgsql.EnableLegacyTimestampBehavior` to `true`. This is process wide.
2. Registers and validates `PostgresOptions`.
3. Picks the connection string (below).
4. Registers a scoped `IConnectionFactory` as `NpgsqlConnectionFactory` for Dapper reads.
5. Registers the four save-changes interceptors as singletons (see the note below).
6. Calls `AddDbContext<TDbContext>` with `UseNpgsql`, `MigrationsAssembly`, `EnableRetryOnFailure(5, 10 seconds)`, `UseSnakeCaseNamingConvention()` and `StronglyTypedIdValueConverterSelector<long>`. The EF Core pending-model-changes warning is ignored.
7. Calls Aspire's `EnrichNpgsqlDbContext<TDbContext>()` for the health check and instrumentation.
8. Registers `IDbFacadeResolver` and `IDomainEventContext` as scoped services that return the context.
9. Scans the assemblies for repositories and unit-of-work types and registers them transient, as their interfaces and as themselves.

### Connection string resolution

| Case | Result |
| --- | --- |
| `connectionStringName` is set and `ConnectionStrings:<name>` has a value | Uses it. |
| Otherwise | Uses `PostgresOptions:ConnectionString`. Throws `InvalidOperationException` when it is null. |

Aspire injects `ConnectionStrings__<name>` as an environment variable. Aspire-specific switches live under `Aspire:Npgsql:EntityFrameworkCore:PostgreSQL`, for example `DisableHealthChecks`.

### PostgresOptions

| Setting | Env variable | Default | Effect |
| --- | --- | --- | --- |
| `PostgresOptions:ConnectionString` | `PostgresOptions__ConnectionString` | none | Used when no named connection string has a value. |
| `PostgresOptions:MigrationAssembly` | `PostgresOptions__MigrationAssembly` | none | Name of the assembly that holds migrations, used when `migrationAssembly` is not passed. |
| `PostgresOptions:UseInMemory` | `PostgresOptions__UseInMemory` | `false` | Declared, but not read by the registration. Has no effect. |

```json
{
  "PostgresOptions": {
    "ConnectionString": "Host=localhost;Port=5432;Database=orders;Username=app;Password=<secret>",
    "MigrationAssembly": "Orders.Migrations"
  }
}
```

```bash
PostgresOptions__ConnectionString=Host=localhost;Port=5432;Database=orders;Username=app;Password=<secret>
PostgresOptions__MigrationAssembly=Orders.Migrations
```

> [!WARNING]
> Keep the password out of `appsettings.json` committed to source control. Use environment variables, user secrets or a secret store.

### Interceptors are probably not attached

`AddPostgresDbContext` registers `ConcurrencyInterceptor`, `AuditInterceptor`, `SoftDeleteInterceptor` and `AggregatesDomainEventsStorageInterceptor` under `ISaveChangesInterceptor`, but then adds `sp.GetServices<IInterceptor>()` to the options. The container matches the exact registered service type, so those registrations are not returned, and the interceptors are not attached. Attach them yourself, as shown in [Core persistence](/guide/modules/core/persistence), until this is changed.

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    connectionStringName: "ordersdb",
    dbContextBuilder: o => o.AddInterceptors(new AuditInterceptor(), new SoftDeleteInterceptor()));
```

### Retry and transactions

The retry strategy retries 5 times with at most 10 seconds between attempts. A user-initiated transaction must run inside the execution strategy (`context.Database.CreateExecutionStrategy()`). `EfTxBehavior` and the migration worker already do this.

## Migrations and seeding

`AddMigration` registers a hosted service that migrates the database and runs a seeder when the host starts, before the app accepts work.

```csharp
builder.AddMigration<OrdersDbContext>();                         // migrate only

builder.AddMigration<OrdersDbContext>(async (ctx, sp) =>         // migrate and seed with a delegate
{
    if (!await ctx.Set<Category>().AnyAsync())
    {
        ctx.Add(new Category("General"));
        await ctx.SaveChangesAsync();
    }
});

builder.AddMigration<OrdersDbContext, OrdersSeeder>();           // migrate and seed with a class
```

```csharp
public class OrdersSeeder : IDataSeeder<OrdersDbContext>
{
    public async Task SeedAsync(OrdersDbContext context) { /* idempotent seed */ }
}
```

`MigrationSeedWorker<TContext>` creates a scope, resolves the context, the seeder and a logger, then inside `CreateExecutionStrategy().ExecuteAsync` calls `Database.MigrateAsync()` followed by `seeder.SeedAsync(context)`. It records OpenTelemetry activities from the source `DbMigrations`, which `AddMigration` adds to tracing. Failures are logged, tagged on the activity, and rethrown, so the host fails to start.

> [!IMPORTANT]
> The seeder runs on every start. Make it idempotent. With several instances starting at once, concurrent migrations can race, so run migrations in a single job or an init container in production (see scenario 4).

## Design-time factory

`dotnet ef` needs a way to create the context without running the app. Derive from `DbContextDesignFactoryBase<TDbContext>`:

```csharp
public class OrdersDbContextFactory()
    : DbContextDesignFactoryBase<OrdersDbContext>("PostgresOptions:ConnectionString");
```

The base reads `appsettings.json` and the optional `appsettings.{environment}.json` from the build output folder plus environment variables, then reads the value under the section name you pass. The environment comes from the optional constructor argument, then `ASPNETCORE_ENVIRONMENT`, then `Test`. It configures `UseNpgsql` with snake_case naming and retry, and sets `MigrationsAssembly` to the assembly of the factory class. The context needs a public constructor that takes `DbContextOptions`.

```bash
dotnet ef migrations add Initial --project src/Orders.Migrations --startup-project src/Orders.Api
```

> [!WARNING]
> The factory writes the base directory and the resolved connection string, including any password, to the console. Do not run it in a log-collecting pipeline with real credentials.

## Reads with Dapper and SqlKata

For read models you can skip EF Core. `IConnectionFactory` (`NpgsqlConnectionFactory`) opens an `NpgsqlConnection` on first use and reuses it while it is open. `SqlKataExtensions.QueryAsync<T>` compiles a SqlKata `Query` with the PostgreSQL compiler and runs it through Dapper.

```csharp
public class OrderReadService(IConnectionFactory connections)
{
    public async Task<IReadOnlyList<OrderRow>> RecentAsync(int take)
    {
        var connection = await connections.GetOrCreateConnectionAsync();
        return await connection.QueryAsync<OrderRow>(q => q
            .From("orders")
            .Select("id", "customer_name", "total")
            .OrderByDesc("created")
            .Limit(take));
    }
}
```

Column and table names are snake_case, matching the write model. SqlKata builds parameters, so values you pass through `Where` are bound, not concatenated.

> [!WARNING]
> `QueryOneAsync<T>(this IDbConnection)` compiles an empty `Query` and takes no query argument, so it does not produce a usable statement. Use `QueryAsync<T>` and take the first item instead.

## Usage scenarios

### 1. Local development

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    connectionStringName: null,
    migrationAssembly: typeof(OrdersDbContext).Assembly,
    assembliesToScan: typeof(OrdersDbContext).Assembly);

builder.AddMigration<OrdersDbContext>();
```

```bash
PostgresOptions__ConnectionString=Host=localhost;Database=orders;Username=postgres;Password=postgres
```

Why this configuration: the simplest path. One local Postgres, migrations applied on start, no Aspire.

### 2. Aspire-hosted

```csharp
// AppHost
var pg = builder
    .AddAspirePostgres("pg", persistenceEnabled: true)
    .AddAspirePostgresDatabase("ordersdb", databaseName: "orders");

builder.AddProject<Projects.Orders>("orders").WithReference(pg);
```

```csharp
// Service
builder.AddPostgresDbContext<OrdersDbContext>(connectionStringName: "ordersdb", assembliesToScan: typeof(OrdersDbContext).Assembly);
builder.AddMigration<OrdersDbContext>();
```

Why this configuration: Aspire injects `ConnectionStrings__ordersdb`, and `EnrichNpgsqlDbContext` adds a health check and tracing. No `PostgresOptions` are needed. `AddAspirePostgres` returns a tuple of the server and the builder, and `AddAspirePostgresDatabase` is an extension on that tuple. With `useExistingServerInstance: true` in publish mode, the name is registered as a plain connection string instead. See [Aspire integrations](/guide/modules/aspire-integrations).

### 3. Separate migrations assembly

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    connectionStringName: "ordersdb",
    migrationAssembly: typeof(OrdersMigrationsMarker).Assembly);
```

Why this configuration: keeps migration files out of the domain project. Use the same assembly in the design-time factory, whose `MigrationsAssembly` is the assembly that declares the factory class.

### 4. Production: migrate in a job, run the app without the worker

```csharp
// Migrator host: calls AddMigration
builder.AddPostgresDbContext<OrdersDbContext>("ordersdb");
builder.AddMigration<OrdersDbContext, OrdersSeeder>();

// API host: does NOT call AddMigration
builder.AddPostgresDbContext<OrdersDbContext>("ordersdb");
```

Why this configuration: one migrator runs to completion before the API starts, so replicas do not race on the schema, and a failed migration stops the rollout.

### 5. Extra EF Core settings

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    connectionStringName: "ordersdb",
    dbContextBuilder: o => o
        .EnableSensitiveDataLogging(builder.Environment.IsDevelopment())
        .UseQueryTrackingBehavior(QueryTrackingBehavior.NoTrackingWithIdentityResolution),
    configurator: o => o.MigrationAssembly ??= "Orders.Migrations");
```

Why this configuration: `dbContextBuilder` runs after the defaults, so it is the place to override or add. `configurator` adjusts `PostgresOptions` in code.

### 6. Reads through SqlKata

See the `OrderReadService` above. Why this configuration: queries are shaped by the screen, bypass change tracking, and use the same snake_case schema.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `InvalidOperationException`: connection string not found | No value under `ConnectionStrings:<name>` and no `PostgresOptions:ConnectionString`. |
| Audit or soft-delete columns are not filled | The interceptors are not attached. See above. |
| `dotnet ef` cannot create the context | No design-time factory, no `appsettings.json` in the output folder, or the section name is wrong. |
| Pending model changes error is silent | The warning is deliberately ignored. Run `dotnet ef migrations add` to detect drift. |
| Host fails at startup in `MigrationSeedWorker` | Migration or seeder threw. Read the log entry for the context and the exception. |
| Timestamps behave unexpectedly | The legacy timestamp behavior switch is on for the whole process. |

## Next steps

- [Core persistence](/guide/modules/core/persistence) for the context base, repositories and interceptors.
- [EF Core with Azure Postgres](/guide/modules/persistence-efcore-azure-postgres) for the status of the Azure package.
- [Aspire integrations](/guide/modules/aspire-integrations) for the AppHost side.
- [Health checks](/guide/modules/health-check) and [OpenTelemetry](/guide/modules/opentelemetry) for monitoring.
