---
title: Store data with EF Core and PostgreSQL
description: Add an EF Core DbContext on PostgreSQL with Squirrel, write a repository and unit of work, apply migrations at startup, and wrap a command in a transaction with EfTxBehavior.
---

# Store data with EF Core and PostgreSQL

This tutorial replaces the in-memory store of the earlier tutorials with PostgreSQL. You will define an aggregate, a `DbContext`, a repository, run migrations at start, and make a command transactional.

## 1. Add the packages and start PostgreSQL

```bash
dotnet add package Squirrel.CoreKit
dotnet add package Squirrel.Persistence.EfCore.Postgres
dotnet add package Microsoft.EntityFrameworkCore.Design
docker run -d --name pg -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=shop postgres:17
```

## 2. Model an aggregate

```csharp
using Squirrel.Core.Domain;

namespace Shop.Orders;

public class Order : Aggregate<long>
{
    private Order() { }

    public string Customer { get; private set; } = default!;
    public decimal Total { get; private set; }

    public static Order Place(string customer, decimal total) =>
        new() { Customer = customer, Total = total };
}
```

The database generates `Id`. Details of aggregates, value objects and domain events are in [Domain modeling](/guide/modules/core/domain-modeling).

## 3. Create the DbContext

```csharp
using Microsoft.EntityFrameworkCore;
using Squirrel.Core.Persistence.EfCore;

namespace Shop.Orders;

public class ShopDbContext(DbContextOptions<ShopDbContext> options) : EfDbContextBase(options)
{
    public DbSet<Order> Orders => Set<Order>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ShopDbContext).Assembly);
        base.OnModelCreating(modelBuilder);
    }
}
```

Derive from `EfDbContextBase`, and call the base `OnModelCreating` last. See [Core persistence](/guide/modules/core/persistence).

## 4. Add a repository

```csharp
using Sieve.Services;
using Squirrel.Core.Persistence.EfCore;

namespace Shop.Orders;

public interface IOrderRepository : IRepository<Order, long>;

public class OrderRepository(ShopDbContext db, ISieveProcessor sieve)
    : EfRepositoryBase<ShopDbContext, Order, long>(db, sieve), IOrderRepository;
```

`AddPostgresDbContext` scans your assembly and registers repositories as their interfaces. No repository method saves, the unit of work does.

## 5. Register everything

```json
{
  "ConnectionStrings": {
    "shopdb": "Host=localhost;Database=shop;Username=postgres;Password=postgres"
  }
}
```

```csharp
using Squirrel.Core.Persistence.EfCore;

builder.Services.AddMediator(options =>
{
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.PipelineBehaviors = [typeof(EfTxBehavior<,>)];
});

builder.AddCoreServices();

builder.AddPostgresDbContext<ShopDbContext>("shopdb");
builder.AddMigration<ShopDbContext>();
```

> [!WARNING]
> `AddPostgresDbContext` registers the audit, soft delete, concurrency and domain event interceptors, but they are not attached because of a container lookup mismatch. Attach the ones you need with the `dbContextBuilder` argument, for example `o => o.AddInterceptors(new AuditInterceptor())`. See [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres).

`AddMigration` applies migrations when the host starts, so the database is ready before requests arrive.

## 6. Create the first migration

Add a design-time factory so `dotnet ef` can create the context without running the app:

```csharp
using Squirrel.Persistence.EfCore.Postgres;

public class ShopDbContextFactory()
    : DbContextDesignFactoryBase<ShopDbContext>("PostgresOptions:ConnectionString");
```

Put the connection string under `PostgresOptions:ConnectionString` in `appsettings.json` (or the environment variable `PostgresOptions__ConnectionString`) for the design-time factory, then run:

```bash
dotnet ef migrations add Initial
```

## 7. Write a transactional command

```csharp
using Mediator;
using Squirrel.Abstractions.Commands;
using Squirrel.Abstractions.Persistence.EfCore;

namespace Shop.Orders;

public sealed record PlaceOrder(string Customer, decimal Total) : ITxCommand<long>;

public sealed class PlaceOrderHandler(IEfUnitOfWork<ShopDbContext> uow, IOrderRepository orders)
    : ICommandHandler<PlaceOrder, long>
{
    public async ValueTask<long> Handle(PlaceOrder command, CancellationToken ct)
    {
        var order = Order.Place(command.Customer, command.Total);
        await orders.AddAsync(order, ct);
        await uow.SaveChangesAsync(ct);
        return order.Id;
    }
}
```

Because `PlaceOrder` implements `ITxCommand<long>`, `EfTxBehavior` wraps the handler in a transaction. The handler saves and the behavior commits. `EfTxBehavior` does not call `SaveChangesAsync` itself.

## 8. Endpoint and check

```csharp
app.MapPost("/orders", async (PlaceOrder command, ICommandBus bus, CancellationToken ct) =>
{
    var id = await bus.SendAsync(command, ct);
    return Results.Created($"/orders/{id}", new { id });
});
```

```bash
curl -X POST http://localhost:5000/orders -H "Content-Type: application/json" -d '{"customer":"Ada","total":42.5}'
```

Check the row with `psql` in the `orders` table. Table and column names use snake_case.

## Variations

| Goal | Use |
| --- | --- |
| Let Aspire supply the database | Chain `AddAspirePostgres(...).AddAspirePostgresDatabase(...)` in the AppHost. See [Aspire integrations](/guide/modules/aspire-integrations). |
| Azure Database for PostgreSQL | [EF Core Azure Postgres](/guide/modules/persistence-efcore-azure-postgres). |
| Fast read models | Dapper and SqlKata helpers in [EF Core PostgreSQL](/guide/modules/persistence-efcore-postgres). |
| Unit tests without a database | In-memory provider, see the scenarios in [Core persistence](/guide/modules/core/persistence). |
| Run migrations in a separate job | Call `AddMigration` only in the migrator host. |

## Next steps

- [Persistence patterns](/guide/concepts/persistence-patterns)
- Continue with [Handle events locally](/tutorials/local-messaging).
