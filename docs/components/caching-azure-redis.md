# Squirrel.Caching.AzureRedis

Placeholder package. It is not implemented yet and contains no public API.

## Install

```bash
dotnet add package Squirrel.Caching.AzureRedis
```

## Use Redis instead

Redis caching is provided by `Squirrel.Caching`. Register it with the name of the connection string that holds the Redis endpoint:

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddCustomCaching("redis");
```

The connection string can also be set with `CacheOptions__RedisDistributedCacheOptions__ConnectionString`. See [Caching](caching.md) for all options.
