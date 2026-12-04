# AGENTS.md

Guidance for coding agents (and humans) working on Bloom. Tool-agnostic: skills live in
`.agents/skills/`, reviewer agents in `.agents/agents/`. Rules marked **(tested)** are enforced
by a test; break one and CI goes red.

## What Bloom is

A self-hosted workout tracker growing into a personal **health data hub**: workouts today, then
body metrics, sleep, recovery, nutrition, and data from wearables/services (Strava now; Garmin,
Apple Health exports, etc. later) on one dashboard. Every new source is a **port + adapter**;
the domain doesn't know where data came from.

## Repo map

| Path | What |
|---|---|
| `src/Bloom.Shared` | Exceptions shared by every layer. Depends on nothing. |
| `src/Bloom.Domain` | Aggregates, entities, value objects, domain events, repository interfaces. Plain C#. |
| `src/Bloom.Application` | Use cases (`IUseCase<In, Out>`), ports (`Contracts/Ports`), read models (`Contracts/Data`). |
| `src/Bloom.Infrastructure` | Adapters: `WebApi` (driving), `Persistence` (EF Core/Postgres), `Auth`, `Strava`, `Caching`. |
| `src/Bloom.Main` | Composition root: DI modules (`Modules/*`), `Program.cs`. The only project that references everything. |
| `tests/UnitTests` | Domain + use-case tests with in-memory test doubles (`Application/Mocks`). |
| `tests/ArchitectureTests` | Layering, ports & adapters and DDD rules (NetArchTest + reflection). |
| `tests/IntegrationTests` | Real Postgres (Testcontainers): migrations, repository round-trips, query side. |
| `frontend/bloom` | React 19 + Vite. Feature folders in `src/features/<feature>/`, global CSS in `src/assets/css/`. |
| `frontend/bloom/e2e` | Playwright layout + accessibility suite over every page at 8 viewports. |

## Commands

```sh
dotnet build BloomWorkoutTracker.slnx
dotnet test BloomWorkoutTracker.slnx                 # unit + architecture + integration (integration skips without Docker)
dotnet test tests/ArchitectureTests                  # fast, run after any backend structural change

cd frontend/bloom
npm test                                             # vitest unit tests (incl. breakpoint scale)
npm run build                                        # type-check (app, node and e2e configs) + build
npm run lint
npm run e2e:db                                       # once: throwaway Postgres on 127.0.0.1:5433 (Docker)
npm run e2e                                          # starts API + Vite itself, runs layout/a11y suite
npm run e2e -- --project=phone                       # one viewport
npm run e2e:report                                   # open the HTML report (screenshots per page × viewport)
```

New EF migration:
`dotnet ef migrations add <Name> --project src/Bloom.Infrastructure --startup-project src/Bloom.Main --context PostgresDomainDbContext`
(the integration suite fails if the model changed without one **(tested)**).

## Backend architecture

Clean Architecture / ports & adapters with a DDD core. Dependencies point inward only:
`Shared ← Domain ← Application ← Infrastructure ← Main`.

### Layer rules **(tested: `tests/ArchitectureTests/LayerDependencyTests.cs`)**
- Domain references only Shared, plus `Optional`. No ASP.NET, EF, Npgsql, `HttpClient`, configuration, DI, logging.
- Application references Domain and Shared and only `Microsoft.Extensions.Logging.Abstractions`. No ASP.NET, EF,
  `HttpClient`, `IConfiguration`, `IOptions`, DI. Anything that does I/O is a **port** it calls.
- Infrastructure never references `Bloom.Main`.
- Keep packages to match: don't add framework packages to `Bloom.Domain` / `Bloom.Application` csproj files.

### Ports and adapters **(tested: `AdapterTests.cs`, `UseCaseTests.cs`)**
- **Driving side:** HTTP → controller (static class, `Infrastructure/WebApi/Controllers/<Feature>/`) → `IUseCase<In, Out>`.
  Controllers translate HTTP to an Input record and the Output to a response. They never touch repositories,
  `IUnitOfWork`, EF or `Persistence`.
- **Driven side:** ports are interfaces in `Bloom.Application.Contracts.Ports` (plus the immutable records they
  exchange). Their adapters live in `Bloom.Infrastructure`; Domain/Application never implement a driven port.
  Every driven port has an adapter.
- Repository interfaces (one per aggregate) live in Domain; implementations live in `Infrastructure.Persistence`.
- Use cases live in `Bloom.Application.<Feature>` (never `Contracts`). Infrastructure may only **decorate** a use case
  (e.g. caching in `Infrastructure/Caching`), never hold business logic.
- Use case `…Input` / `…Output` types are immutable records.
- Register in the composition root: use cases in `Main/Modules/Application/Module.cs`, adapters in their own module
  (`Main/Modules/<Adapter>/Module.cs`), routes in `Infrastructure/WebApi/Routes.cs`.

### DDD building blocks **(tested: `DomainModelTests.cs`)**
- **Aggregates** derive from `AggregateRoot<TId>` and are the unit of persistence; each has an `I<Aggregate>Repository`.
  Child entities (`Entity<TId>`) are only reached through their root; repositories never return them.
- **Entities** change through behaviour methods that enforce invariants; no public setters.
- **Value objects** are records deriving `ValueObject` in `<Aggregate>.ValueObjects`, immutable, with private
  constructors and a validating static `Create(...)`.
- **Domain events** implement `IDomainEvent` (via `BaseDomainEvent`), live in `<Aggregate>.DomainEvents`, are immutable,
  and are raised with `RaiseDomainEvent`; EF publishes them after save.
- Writes go through repositories + `IUnitOfWork.Do()`. Reads for screens can go through query ports
  (`I…Query` → `QueryDbContext` + `*Data` records); integration tests check both sides map the same tables.

### Adding a health data source
Follow `.agents/skills/add-health-data-source/SKILL.md`. Short version: domain model first (source-agnostic),
port in `Contracts/Ports`, adapter in `Infrastructure/<Source>`, mapping in Application, module in Main,
idempotent imports via `ExternalId`, tokens encrypted at rest (see `StravaConnectionConfiguration`).

## Frontend UI/UX rules

### Layout and breakpoints **(tested)**
- Desktop-first: base styles target wide screens, `@media (max-width: …)` narrows them. No `min-width` queries.
- Only the scale in `src/utils/breakpoints.ts`: **480 · 640 · 768 · 1024 · 1300 · 1500** (`breakpoints.test.ts`).
  768 is where the sidebar becomes the bottom nav and controls become thumb-sized.
- At every viewport (320 → 1920) no page scrolls sideways, nothing sticks out of the screen unless it's inside a
  container that scrolls/clips on purpose, and text is never cut without an ellipsis (`e2e/layout.spec.ts`).
  Wide content (tables, sheets, code) goes in an `overflow-x: auto` wrapper.
- Use `rem` for sizes (root stays 16px), the CSS custom properties in `shared.css` (`--text-*`, `--radius-*`,
  colours) and the shared button system in `screen.css`. Don't hard-code colours or sizes in components.

### Touch and accessibility **(tested: axe-core WCAG 2.2 AA + custom checks)**
- Every control has at least a 24×24 px hit box (WCAG 2.5.8); primary actions aim for 44 px on touch. Small text
  links/buttons grow their hit box with padding + equal negative margin inside `@media (pointer: coarse)`
  (see the TOUCH TARGETS section at the end of `components.css`).
- Text contrast ≥ 4.5:1 (≥ 3:1 for large text). `--ink-muted` is the lightest allowed text colour on light
  surfaces; never fade text with `opacity`. Check dark mode (`.dark` on the root) too.
- A scrollable region without focusable content gets `tabIndex={0} role="region" aria-label="…"`.
- Visible text is part of the accessible name (don't override a button's text with a different `aria-label`).
- `<dl>` contains only `dt`/`dd` (optionally wrapped in `div`); ARIA roles get their required children
  (don't put `role="table"` around a real `<table>`).
- Respect `prefers-reduced-motion`; keyboard: popups trap Tab and close on Escape (existing pattern).

### Adding a page
Add it to `App.tsx` **and** `e2e/routes.ts` so the layout suite covers it at every viewport.

## Definition of done
1. `dotnet test BloomWorkoutTracker.slnx` green (with Docker running, so integration tests actually run).
2. `npm test`, `npm run lint` and `npm run build` green in `frontend/bloom`.
3. UI changed → `npm run e2e` green and you looked at the report screenshots for phone, tablet and desktop.
4. New rule worth keeping? Encode it as a test (architecture/breakpoint/e2e) and mention it here.

## Reviewer agents
- `.agents/agents/architecture-reviewer.md`: backend diffs against the rules above.
- `.agents/agents/ui-reviewer.md`: UI diffs against the UI/UX rules, using the e2e report.
