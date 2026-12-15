import Link from 'next/link'
import { basePath } from '../site/config.mjs'

const features = [
  {
    title: 'Compose by concern',
    body: 'Add only the libraries your service needs, from core abstractions to persistence and web infrastructure.'
  },
  {
    title: 'Built for .NET 10',
    body: 'Centralized package management, analyzers, modern hosting APIs, and cloud-native integrations.'
  },
  {
    title: 'Open and reusable',
    body: 'Source-first libraries published independently as Squirrel NuGet packages.'
  }
]

export function Landing() {
  return (
    <div className="sq-landing">
      <section className="sq-hero">
        <div className="sq-hero-copy">
          <p className="sq-eyebrow">
            <img src={`${basePath}/squirrel.png`} alt="" width={22} height={22} />
            Squirrel
          </p>
          <h1>Building blocks for cloud-native .NET</h1>
          <p className="sq-lead">
            Composable libraries for messaging, persistence, observability, resilience, web APIs, and application
            infrastructure.
          </p>
          <div className="sq-actions">
            <Link className="sq-button" href="/guide/quickstart">
              Get started
            </Link>
            <Link className="sq-button sq-button-ghost" href="/guide/packages">
              Explore packages
            </Link>
          </div>
        </div>
        <div className="sq-hero-visual">
          <img src={`${basePath}/squirrel.png`} alt="" width={300} height={300} />
        </div>
      </section>

      <section className="sq-features">
        {features.map((feature) => (
          <article className="sq-card" key={feature.title}>
            <h3>{feature.title}</h3>
            <p>{feature.body}</p>
          </article>
        ))}
      </section>
    </div>
  )
}
