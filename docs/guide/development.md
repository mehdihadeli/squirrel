---
title: Development
description: Repository layout, build and test commands, central package management, documentation authoring rules and the pull request checklist for contributing to Squirrel.
---

# Development

This page is for contributors to the Squirrel repository.

## Repository layout

```text
Squirrel/
├── src/                    one folder per package: Squirrel.*
├── tests/
│   ├── Squirrel.Component/
│   │   ├── Squirrel.Component.UnitTests/
│   │   └── Squirrel.Component.IntegrationTests/
│   └── Shared/Tests.Shared/
├── docs/                   Markdown sources and the Nextra site
├── scripts/                version calculation and release scripts
├── Directory.Build.props   shared build settings
├── Directory.Packages.props central package versions
├── global.json             SDK pin and test runner
├── Squirrel.slnx           full solution
├── Squirrel.UnitTests.slnf       unit test filter
└── Squirrel.IntegrationTests.slnf integration test filter
```

Every source component has a matching unit and integration test project. Some are intentionally empty to provide a stable place for future tests.

## Build and test

```bash
dotnet restore Squirrel.slnx
dotnet build Squirrel.slnx -c Release
dotnet test --solution Squirrel.UnitTests.slnf -c Release
```

`global.json` selects the .NET SDK and the `Microsoft.Testing.Platform` runner. Integration tests may require containers (databases, brokers). Run them separately:

```bash
dotnet test --solution Squirrel.IntegrationTests.slnf -c Release
```

> [!NOTE]
> The exact `dotnet test` arguments depend on the SDK and test runner version. If a command is rejected, run `dotnet test --help` and adjust.

## Central package management

Package versions live in `Directory.Packages.props`. Add a `PackageVersion` there and reference the package without a version in the project. Do not hard-code versions in `.csproj` files.

## Versioning

Versions come from `version.json` through Nerdbank.GitVersioning. Release builds need the full Git history and `PublicRelease=true` for stable packages:

```bash
dotnet pack src/Squirrel.Core/Squirrel.Core.csproj -c Release -p:PublicRelease=true
```

See [Versioning and releases](/guide/versioning) for the preview, release candidate, stable and GitHub Actions flow. Do not introduce another versioning system.

## Working on the documentation

The site is a Nextra application in `docs/`. Markdown files under `docs/guide` and `docs/tutorials` are converted to MDX pages, an `llms.txt` index, an `llms-full.txt` bundle and per-page `.md` files.

```bash
cd docs
npm install
npm run dev      # regenerates content, starts the dev server
npm run build    # production build and search index
```

Rules for pages:

| Rule | Reason |
| --- | --- |
| Frontmatter has `title` and `description`, then a single `#` heading equal to the title. | Used for navigation, search and `llms.txt`. |
| Internal links are absolute and extensionless, for example `/guide/modules/core`. | The generator maps them to site and Markdown URLs. |
| Wrap generics, braces and angle brackets in backticks or code fences. | Pages compile as MDX, and raw `<` or `{` break the build. |
| Escape `\|` inside table cells. | Otherwise the table splits. |
| Verify every API against `src/` before documenting it. | Docs must match the code. |
| New pages are added to `docs/site/config.mjs` for ordering. | Unlisted pages are appended alphabetically. |

See [Using these docs with AI tools](/guide/reference/using-with-ai) for the published AI assets.

## Pull requests

- Keep changes focused on one component.
- Add tests in its matching test project.
- Update documentation when public package behavior changes.
- Do not add package versions to project files, and do not touch `version.json` in an ordinary pull request.

## Next steps

- [Architecture](/guide/architecture)
- [Versioning and releases](/guide/versioning)
