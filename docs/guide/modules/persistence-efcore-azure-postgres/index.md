# Squirrel.Persistence.EfCore.AzurePostgres

`Squirrel.Persistence.EfCore.AzurePostgres` is reserved for Azure Database for PostgreSQL support. The package currently contains no registration code.

## Current status

- The project has no extension methods and no public API. Its only source file is a placeholder.
- There is no DI method to call. Use [Squirrel.Persistence.EfCore.Postgres](/guide/modules/persistence-efcore-postgres) for PostgreSQL, including Azure-hosted servers, by setting its connection string.

## Install

Do not install this package yet. For PostgreSQL, use:

```bash
dotnet add package Squirrel.Persistence.EfCore.Postgres
```

## Next steps

- [EF Core Postgres](/guide/modules/persistence-efcore-postgres): the working PostgreSQL package.
- [Packages](/guide/packages): the full list of Squirrel packages.
