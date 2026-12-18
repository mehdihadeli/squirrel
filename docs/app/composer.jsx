'use client'

import { useEffect, useId, useRef, useState } from 'react'

// Registration lines are the ones documented in each module guide.
const modules = [
  {
    id: 'web',
    label: 'Web',
    detail: 'Problem details and exception handler',
    packageId: 'Squirrel.Web',
    usings: ['Squirrel.Web.ProblemDetail'],
    services: ['builder.AddCustomProblemDetails([typeof(Program).Assembly]);'],
    app: ['app.UseExceptionHandler();']
  },
  {
    id: 'resiliency',
    label: 'Resiliency',
    detail: 'Service discovery and HTTP retries',
    packageId: 'Squirrel.Resiliency',
    usings: ['Squirrel.Resiliency'],
    services: ['builder.AddCustomResiliency();'],
    app: []
  },
  {
    id: 'otel',
    label: 'OpenTelemetry',
    detail: 'Traces, metrics and logs',
    packageId: 'Squirrel.OpenTelemetry',
    usings: ['Squirrel.OpenTelemetry.Extensions'],
    services: ['builder.AddDefaultOpenTelemetry();'],
    app: ['app.MapDefaultOpenTelemetry();']
  },
  {
    id: 'health',
    label: 'Health checks',
    detail: 'Liveness and readiness endpoints',
    packageId: 'Squirrel.HealthCheck',
    usings: ['Squirrel.HealthCheck'],
    services: ['builder.AddDefaultHealthChecks();'],
    app: ['app.MapDefaultHealthChecks();']
  },
  {
    id: 'validation',
    label: 'Validation',
    detail: 'FluentValidation by assembly scan',
    packageId: 'Squirrel.Validation',
    usings: ['Squirrel.Validation.Extensions'],
    services: ['builder.Services.AddCustomValidators(typeof(Program).Assembly);'],
    app: []
  },
  {
    id: 'caching',
    label: 'Caching',
    detail: 'HybridCache and Redis',
    packageId: 'Squirrel.Caching',
    usings: ['Squirrel.Caching.Extensions'],
    services: ['builder.AddCustomCaching();'],
    app: []
  },
  {
    id: 'openapi',
    label: 'OpenAPI',
    detail: 'Generated API documents',
    packageId: 'Squirrel.OpenApi',
    usings: ['Squirrel.OpenApi.AspnetOpenApi.Extensions'],
    services: ['builder.AddAspnetOpenApi(["v1"]);'],
    app: ['app.UseAspnetOpenApi();']
  }
]

const initiallyChecked = ['web', 'otel', 'health']

const mediatorBlock = [
  'builder.Services.AddMediator(options =>',
  '{',
  '    options.ServiceLifetime = ServiceLifetime.Scoped;',
  '    options.PipelineBehaviors =',
  '    [',
  '        typeof(DiagnosticsPipelineBehavior<,>),',
  '        typeof(LoggingBehavior<,>),',
  '    ];',
  '});'
]

function buildTerminal(selected) {
  return [
    'dotnet add package Squirrel.CoreKit',
    ...selected.map((item) => `dotnet add package ${item.packageId}`),
    'dotnet add package Mediator.Abstractions',
    'dotnet add package Mediator.SourceGenerator'
  ]
}

function buildProgram(selected) {
  const usings = [
    'Squirrel.Core.Extensions',
    'Squirrel.Core.Pipelines',
    ...selected.flatMap((item) => item.usings)
  ].sort()
  const services = selected.flatMap((item) => item.services)
  const app = selected.flatMap((item) => item.app)
  return [
    ...usings.map((name) => `using ${name};`),
    '',
    'var builder = WebApplication.CreateBuilder(args);',
    '',
    ...mediatorBlock,
    '',
    'builder.AddCoreServices();',
    ...services,
    '',
    'var app = builder.Build();',
    ...app,
    '',
    'app.Run();'
  ]
}

const tokenPattern = /\b(using|var|typeof|new)\b|("[^"]*")|(\/\/.*)/g

function Line({ text }) {
  if (text.startsWith('dotnet add package ')) {
    return <><span className="sq-tok-command">dotnet</span> add package <span className="sq-tok-package">{text.slice(19)}</span></>
  }
  const parts = []
  let last = 0
  for (const match of text.matchAll(tokenPattern)) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    const kind = match[1] ? 'kw' : match[2] ? 'str' : 'cmt'
    parts.push(
      <span key={match.index} className={`sq-tok-${kind}`}>
        {match[0]}
      </span>
    )
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts.length ? parts : ' '}</>
}

function CodeLine({ text, live }) {
  // Captured at mount: only lines added after the first paint animate.
  const [isNew] = useState(live)
  return (
    <span className="sq-line" data-new={isNew ? '' : undefined}>
      <Line text={text} />
    </span>
  )
}

function CodeLines({ lines, live }) {
  const seen = new Map()
  return (
    <code>
      {lines.map((text) => {
        const count = (seen.get(text) ?? 0) + 1
        seen.set(text, count)
        return <CodeLine key={`${text}#${count}`} text={text} live={live} />
      })}
    </code>
  )
}

const tabs = [
  { id: 'terminal', label: 'Terminal' },
  { id: 'program', label: 'Program.cs' }
]

export function Composer() {
  const baseId = useId()
  const [checked, setChecked] = useState(initiallyChecked)
  const [tab, setTab] = useState('terminal')
  const [live, setLive] = useState(false)
  const [copied, setCopied] = useState(false)
  const tabRefs = useRef({})

  // Lines animate only after the first paint, so page load stays still.
  useEffect(() => setLive(true), [])

  const selected = modules.filter((item) => checked.includes(item.id))
  const lines = tab === 'terminal' ? buildTerminal(selected) : buildProgram(selected)

  const toggle = (id) => {
    setChecked((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))
    setCopied(false)
  }

  const onTabKeyDown = (event) => {
    const index = tabs.findIndex((item) => item.id === tab)
    let next = index
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else return
    event.preventDefault()
    setTab(tabs[next].id)
    tabRefs.current[tabs[next].id]?.focus()
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="sq-composer">
      <fieldset className="sq-picks">
        <legend>Add to a new service</legend>
        <ul>
          {modules.map((item) => (
            <li key={item.id}>
              <label>
                <input type="checkbox" checked={checked.includes(item.id)} onChange={() => toggle(item.id)} />
                <span className="sq-pick-name">{item.label}</span>
                <span className="sq-pick-detail">{item.detail}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="sq-output">
        <div className="sq-output-bar">
          <div role="tablist" aria-label="Generated output" onKeyDown={onTabKeyDown}>
            {tabs.map((item) => (
              <button
                key={item.id}
                id={`${baseId}-${item.id}-tab`}
                ref={(node) => {
                  tabRefs.current[item.id] = node
                }}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                aria-controls={`${baseId}-panel`}
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button type="button" className="sq-copy" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-${tab}-tab`}
          tabIndex={0}
          data-language={tab === 'terminal' ? 'bash' : 'csharp'}
        >
          <CodeLines lines={lines} live={live} />
        </pre>
        <p className="sq-output-note" aria-live="polite">
          {copied ? 'Copied to clipboard.' : 'Persistence and messaging packages are listed in the package catalog.'}
        </p>
      </div>
    </div>
  )
}
