---
title: EF Core with Azure Database for PostgreSQL
description: Status of the Squirrel.Persistence.EfCore.AzurePostgres package and how to run the Squirrel PostgreSQL module against Azure Database for PostgreSQL today.
---

# EF Core with Azure Database for PostgreSQL

`Squirrel.Persistence.EfCore.AzurePostgres` is reserved for Azure Database for PostgreSQL integration. It contains no usable code yet: the only source file is an empty static class named `Class1`, and the project only references `Squirrel.Core`, `Aspire.Hosting.Azure.PostgreSQL` and `Aspire.Azure.Npgsql.EntityFrameworkCore.PostgreSQL`. Azure-hosted PostgreSQL works today through the standard [PostgreSQL module](/guide/modules/persistence-efcore-postgres).

## At a glance

- **Package:** `Squirrel.Persistence.EfCore.AzurePostgres` (placeholder, do not install for functionality)
- **Public API:** none
- **Use instead:** `Squirrel.Persistence.EfCore.Postgres`
- **Related:** [EF Core with PostgreSQL](/guide/modules/persistence-efcore-postgres), [Aspire integrations](/guide/modules/aspire-integrations)

## What works today

Azure Database for PostgreSQL speaks the PostgreSQL protocol, so Npgsql connects to it like any server. Use a connection string with TLS and a password:

```text
Host=<server>.postgres.database.azure.com;Port=5432;Database=orders;Username=<user>;Password=<secret>;SSL Mode=Require
```

```csharp
builder.AddPostgresDbContext<OrdersDbContext>(
    connectionStringName: "ordersdb",
    assembliesToScan: typeof(OrdersDbContext).Assembly);
```

```bash
ConnectionStrings__ordersdb=Host=<server>.postgres.database.azure.com;Port=5432;Database=orders;Username=<user>;Password=<secret>;SSL Mode=Require
```

Everything else (retry, snake_case naming, migrations, interceptors) comes from the PostgreSQL module. See that page for the full option list.

> [!WARNING]
> `AddPostgresDbContext` passes the connection string straight to `UseNpgsql`. It does not obtain Microsoft Entra ID tokens. For passwordless access, configure the Npgsql data source with a token provider in your own code, using the `dbContextBuilder` callback, or wait for this package. Verify the approach against Npgsql and Azure documentation.

## Usage scenarios

### 1. Aspire local, Azure in production

```csharp
// AppHost
var pg = builder
    .AddAspirePostgres("pg", useExistingServerInstance: true)
    .AddAspirePostgresDatabase("ordersdb", databaseName: "orders");
builder.AddProject<Projects.Orders>("orders").WithReference(pg);
```

In run mode a PostgreSQL container starts. In publish mode, with `useExistingServerInstance: true`, the name is registered as a plain connection string that you provide as `ConnectionStrings__ordersdb`, pointing at Azure.

Why this configuration: the service code stays identical between environments.

### 2. Azure with a password from a secret store

Put the connection string in Key Vault or an App Service setting named `ConnectionStrings__ordersdb`. The service reads it through `connectionStringName: "ordersdb"`. Why this configuration: the secret never lives in the repository.

### 3. Migrations against Azure from CI

Run `dotnet ef database update` from a job with the same connection string, or run a migrator host that calls `AddMigration`, and deploy the API without the migration worker. See the production scenario in [EF Core with PostgreSQL](/guide/modules/persistence-efcore-postgres).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| SSL or certificate errors | Missing `SSL Mode=Require` or an untrusted root. |
| Connection refused or timeout | Server firewall or private endpoint rules do not allow the client. |
| Authentication failed | Wrong user format for your server tier, or the password rotated. |

## Next steps

- [EF Core with PostgreSQL](/guide/modules/persistence-efcore-postgres)
- [Core persistence](/guide/modules/core/persistence)
- [Packages](/guide/packages)
