---
title: Tutorials
description: Step-by-step walkthroughs that combine several Squirrel packages in one small service, from the first host to caching, persistence, local messaging and observability.
---

# Tutorials

Step-by-step walkthroughs that combine several Squirrel packages in one small service. Each tutorial builds on the previous one, and links to the [module guides](/guide/packages) for reference detail.

## Path

| Order | Tutorial | You will learn |
| --- | --- | --- |
| 1 | [Build your first service](/tutorials/first-service) | Host setup, Mediator, a command, a query and an endpoint. |
| 2 | [Cache a query](/tutorials/query-caching) | `CacheQuery`, key design, invalidation, pipeline registration. |
| 3 | [Store data with EF Core and PostgreSQL](/tutorials/efcore-postgres) | `DbContext`, migrations, unit of work and transactional commands. |
| 4 | [Handle events locally](/tutorials/local-messaging) | Integration events with the in-memory Wolverine bus. |
| 5 | [Add observability](/tutorials/observability) | Catalog-inspired OTLP logging through a Collector to Loki and Grafana. |

## Before you begin

- .NET SDK 10.
- A new ASP.NET Core web project (`dotnet new web`).
- Docker, for tutorials that need Redis or PostgreSQL.
- Access to the Squirrel NuGet packages. See the [quickstart](/guide/quickstart).

For a real-service reading path across these topics, see [A real catalog service](/guide/architecture#a-real-catalog-service). For a complete handler-to-problem-response walkthrough, see [Exception handling](/guide/modules/web/exception-handling#catalog-product-handler-to-http-response).

> [!TIP]
> Want concepts first? Read [CQRS and the pipeline](/guide/concepts/cqrs-and-pipeline), then come back.
