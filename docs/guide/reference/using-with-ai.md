---
title: Using these docs with AI tools
description: How AI assistants and agents can read the Squirrel documentation through llms.txt, llms-full.txt and per-page Markdown, with prompts and conventions that give accurate answers.
---

# Using these docs with AI tools

The documentation is published in two forms: the website for people, and plain Markdown assets for AI assistants. Both are generated from the same source files in the repository, so they never drift apart.

## Published assets

| URL (relative to the site root) | Content | Use |
| --- | --- | --- |
| `/llms.txt` | Index of every page with title, description and Markdown link | Start here to find the right page. |
| `/llms-full.txt` | Every page concatenated | Load into a large-context model or index in a vector store. |
| `/<page path>.md` | One page as Markdown, for example `/guide/modules/web.md` | Fetch a single topic cheaply. |
| `/sitemap.xml` | All HTML pages | Crawlers. |
| `/robots.txt` | Crawling rules and the `llms.txt` pointer | Crawlers. |

The Markdown URL of a page is its HTML URL without the trailing slash plus `.md`, and the home page is `/index.md`.

```mermaid
flowchart LR
    SRC[docs/*.md in the repository] --> GEN[docs build script]
    GEN --> SITE[HTML site]
    GEN --> L1[llms.txt]
    GEN --> L2[llms-full.txt]
    GEN --> L3[per-page .md]
    AI[AI assistant] --> L1
    L1 --> L3
```

## Page conventions that help models

Every page follows the same layout, so retrieval and quoting are predictable:

- A title and a one-paragraph definition at the top.
- An **At a glance** list with package id, namespaces, install command, registration method, options and key types.
- Option tables with defaults and the matching environment variable.
- **Usage scenarios** with complete snippets and a "why this configuration" explanation.
- A **Troubleshooting** table and **Next steps** links.
- `[!WARNING]` callouts where documented behavior differs from what you might expect, based on reading the source.

## Recommended workflow

1. Fetch `/llms.txt`, pick the page that matches the task.
2. Fetch that page as Markdown, and the pages it links under **Related** or **Next steps**.
3. Generate code from the snippets, keeping namespaces and method names exactly as written.
4. Verify by compiling. The docs are checked against the source, but compilation is the final authority.

## Prompt templates

```text
Read https://<site>/llms.txt, then the pages for Squirrel.Caching and
Squirrel.Persistence.EfCore.Postgres. Add query caching to my GetProduct query
and invalidate it in UpdateProduct. Use only APIs shown in those pages.
```

```text
Using the Squirrel OpenTelemetry page, configure my service to send traces to
Jaeger and metrics to Prometheus in Docker compose. List the environment variables.
```

```text
Review my Program.cs against the Squirrel Quickstart and the Core page. Point out
registration order problems, missing behaviors and any documented warnings that apply.
```

## Package naming

- The foundation package is installed as `Squirrel.CoreKit`, while its namespaces are `Squirrel.Core.*`.
- All other packages have an id equal to the project name, for example `Squirrel.Web`.

## Limitations to tell your assistant

- Some modules document **known gaps** found while reading the source (for example options that are declared but not used). Ask the assistant to respect those callouts rather than assume the feature works.
- Package versions are not hard-coded in the docs. Use the latest version from NuGet.
- The docs describe the code in the repository at publication time.

## Contributing to AI-readability

When you write a page, follow the rules in [Development](/guide/development). Use absolute extensionless internal links, keep generics inside backticks, and prefer explicit tables over prose for options.

## Next steps

- [Quickstart](/guide/quickstart)
- [Package catalog](/guide/packages)
- [Glossary](/guide/reference/glossary)
