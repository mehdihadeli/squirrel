# Squirrel.Caching.AzureRedis

`Squirrel.Caching.AzureRedis` is reserved for Azure Cache for Redis support. The package currently contains no registration code.

## Current status

- The project has no source files and no public API.
- There is no DI method to call, and no options to configure.
- To use Azure Cache for Redis today, set `CacheOptions:RedisDistributedCacheOptions:ConnectionString` to the Azure endpoint and call `AddCustomCaching`. See [Squirrel.Caching](/guide/modules/caching).

## Install

Do not install this package yet.

## Next steps

- [Squirrel.Caching](/guide/modules/caching): the working caching package.
- [Packages](/guide/packages): the full list of Squirrel packages.
