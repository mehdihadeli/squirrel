import Link from 'next/link'
import { Composer } from './composer'
import { basePath } from '../site/config.mjs'

const paths = [
  {
    title: 'A minimal API',
    packages: 'CoreKit, Web, HealthCheck, OpenTelemetry',
    href: '/guide/quickstart'
  },
  {
    title: 'An API on PostgreSQL',
    packages: 'Adds Persistence.EfCore.Postgres',
    href: '/tutorials/efcore-postgres'
  },
  {
    title: 'An event-sourced service',
    packages: 'Adds Persistence.Marten or Persistence.EventStoreDB',
    href: '/guide/concepts/event-sourcing'
  },
  {
    title: 'A service that publishes integration events',
    packages: 'Adds Integration.Wolverine',
    href: '/guide/modules/wolverine'
  },
  {
    title: 'A modular monolith',
    packages: 'CoreKit, Web, Integration.Wolverine.InMemory',
    href: '/guide/concepts/modular-composition'
  },
  {
    title: 'An Aspire AppHost',
    packages: 'AspireIntegrations',
    href: '/guide/modules/aspire-integrations'
  }
]

const topics = [
  {
    title: 'Send commands and queries through one pipeline',
    body: 'Handlers sit behind command and query buses. Logging, diagnostics, validation and caching attach as pipeline behaviors, so handlers hold only business logic.',
    href: '/guide/concepts/cqrs-and-pipeline',
    link: 'CQRS and the pipeline'
  },
  {
    title: 'Publish events and messages reliably',
    body: 'Domain events stay in process. Integration events travel through Wolverine, with an outbox and inbox when you need durability.',
    href: '/guide/concepts/events-and-messaging',
    link: 'Events and messaging'
  },
  {
    title: 'Store aggregates or event streams',
    body: 'Repositories and a unit of work for EF Core and MongoDB, plus event stores on Marten and EventStoreDB.',
    href: '/guide/concepts/persistence-patterns',
    link: 'Persistence patterns'
  },
  {
    title: 'Return the same error shape from every endpoint',
    body: 'Exceptions map to RFC 9457 problem details through one registration, so clients handle failures the same way everywhere.',
    href: '/guide/modules/web/exception-handling',
    link: 'Exception handling'
  },
  {
    title: 'See what a service is doing',
    body: 'OpenTelemetry traces, metrics and logs leave through a collector, with health endpoints for liveness and readiness.',
    href: '/guide/concepts/observability',
    link: 'Observability'
  }
]

export function Landing() {
  return (
    <div className="sq-landing">
      <section className="sq-hero" aria-labelledby="sq-hero-title">
        <img className="sq-hero-art" src={`${basePath}/squirrel.png`} alt="" />
        <div className="sq-hero-copy">
          <h1 id="sq-hero-title">Squirrel</h1>
          <p className="sq-hero-subtitle">Building blocks for cloud-native .NET</p>
          <p className="sq-lead">
            Choose the pieces a service needs. Each Squirrel package covers one concern, such as commands and
            queries, messaging, persistence, web APIs, resiliency or telemetry, and installs on its own.
          </p>
          <div className="sq-actions">
            <Link className="sq-button" href="/guide/quickstart">
              Read the quickstart
            </Link>
            <Link className="sq-button sq-button-ghost" href="/guide/packages">
              Browse packages
            </Link>
          </div>
          <p className="sq-origin">Extracted from a production food-delivery microservices platform. Targets .NET 10.</p>
        </div>
      </section>

      <section className="sq-highlights" aria-label="Explore Squirrel">
        <Link href="/guide/concepts/cqrs-and-pipeline">
          <strong>Commands and queries</strong>
          <span>Build application workflows with handlers and pipeline behaviors.</span>
        </Link>
        <Link href="/guide/concepts/events-and-messaging">
          <strong>Events and messaging</strong>
          <span>Connect services with domain and integration events.</span>
        </Link>
        <Link href="/guide/concepts/persistence-patterns">
          <strong>Persistence</strong>
          <span>Choose an adapter for your data and architecture.</span>
        </Link>
      </section>

      <section className="sq-section sq-build" aria-labelledby="sq-build-title">
        <div>
          <h2 id="sq-build-title">Compose your service</h2>
          <p>Start with the packages you need and see how they fit together.</p>
        </div>
        <Composer />
      </section>

      <section className="sq-section" aria-labelledby="sq-paths-title">
        <h2 id="sq-paths-title">Start from what you are building</h2>
        <ul className="sq-paths">
          {paths.map((path) => (
            <li key={path.title}>
              <Link href={path.href}>
                <span className="sq-path-title">{path.title}</span>
                <span className="sq-path-packages">{path.packages}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="sq-section" aria-labelledby="sq-topics-title">
        <h2 id="sq-topics-title">What you can do with it</h2>
        <div className="sq-topics">
          {topics.map((topic) => (
            <details key={topic.title}>
              <summary>{topic.title}</summary>
              <p>{topic.body}</p>
              <Link href={topic.href}>{topic.link}</Link>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}
