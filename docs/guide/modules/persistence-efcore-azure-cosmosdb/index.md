---
title: EF Core with Azure Cosmos DB
description: Status of the Squirrel.Persistence.EfCore.AzureCosmosDB package, which has no code yet, and the alternatives available in Squirrel today.
---

# EF Core with Azure Cosmos DB

`Squirrel.Persistence.EfCore.AzureCosmosDB` is reserved for Azure Cosmos DB support through EF Core. The project contains no source files and no public API. Its project file references `Squirrel.Core`, `Aspire.Hosting.Azure.CosmosDB` and `Aspire.Microsoft.EntityFrameworkCore.Cosmos` for a future integration.

## At a glance

- **Package:** `Squirrel.Persistence.EfCore.AzureCosmosDB` (placeholder, do not install)
- **Public API:** none; no options, no registration method
- **Alternatives in Squirrel:** [MongoDB](/guide/modules/persistence-mongo) for documents, [PostgreSQL](/guide/modules/persistence-efcore-postgres) for relational data, [EventStoreDB](/guide/modules/persistence-eventstoredb) and [Marten](/guide/modules/persistence-marten) for event sourcing
- **Core building blocks:** [Core persistence](/guide/modules/core/persistence)

## Using Cosmos DB today

Squirrel's persistence contracts (`IRepository`, `IEfUnitOfWork`, `IDbFacadeResolver`, `IDomainEventContext`) live in `Squirrel.Abstractions` and `Squirrel.Core`, and they are provider neutral. You can register a Cosmos DB `DbContext` yourself with the EF Core Cosmos provider or the Aspire client integration, and derive the context from `EfDbContextBase` so Squirrel's repositories and unit of work work against it.

```csharp
public class CatalogDbContext(DbContextOptions<CatalogDbContext> options) : EfDbContextBase(options)
{
    public DbSet<Product> Products => Set<Product>();
}

// Register with the Cosmos provider or the Aspire Cosmos integration (see Microsoft docs for the current API),
// then expose the context through the Squirrel interfaces:
builder.Services.AddScoped<IDbFacadeResolver>(sp => sp.GetRequiredService<CatalogDbContext>());
builder.Services.AddScoped<IDomainEventContext>(sp => sp.GetRequiredService<CatalogDbContext>());
```

> [!WARNING]
> Not every Squirrel convention applies to Cosmos DB. `EfTxBehavior` starts a relational transaction through `Database.BeginTransactionAsync`, which the Cosmos provider does not support the same way, and the snake_case and ID converter setup is done by the Postgres module only. Test each part you rely on.

## Usage scenarios

### 1. Document store with Cosmos DB

Register the Cosmos context yourself, scan repositories with Scrutor and use the repositories from `Squirrel.Core`. Skip `EfTxBehavior` for commands, since a single document write is atomic. Why this configuration: it keeps handlers independent of the database.

### 2. Aspire AppHost with an emulator or an Azure resource

Use `Aspire.Hosting.Azure.CosmosDB` in the AppHost (see Microsoft's Aspire Cosmos DB documentation) and pass the reference to the service. Why this configuration: Aspire manages the connection string and the emulator or the Azure resource.

### 3. Choose another module

If you only need document storage with Squirrel conventions, [MongoDB](/guide/modules/persistence-mongo) has a working module. Why this configuration: fewer integration gaps.

## Next steps

- [Core persistence](/guide/modules/core/persistence)
- [Persistence with MongoDB](/guide/modules/persistence-mongo)
- [Packages](/guide/packages)
