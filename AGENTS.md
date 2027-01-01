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
| `frontend/bloom` | React 19 + Vite. Feature folders in `src/features/<feature>/` (feature styles live in `features/<feature>/<feature>.css`, imported by its top components), shared CSS only in `src/assets/css/`. |
| `frontend/bloom/e2e` | Playwright layout + accessibility suite over every page at 8 viewports. |

## Commands

```sh
node scripts/verify.mjs                              # the local gate: CI's checks for the side(s) you changed, in parallel
node scripts/verify.mjs --quick                      # format, build, lint, architecture + unit tests (what pre-push runs)
node scripts/verify.mjs --e2e                        # plus the layout/a11y suite at phone + desktop
node scripts/verify.mjs --all-viewports              # e2e at every viewport, like CI (rarely needed locally)
node scripts/verify.mjs --all                        # both sides, whatever changed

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
npm run e2e -- -g "activity page" --project=desktop  # one describe block, one viewport: the fast loop while working
npm run e2e:report                                   # open the HTML report (screenshots per page × viewport)
npm run knip                                         # dead code, fails only on findings not in knip-baseline.json
npm run api:types                                    # regenerate API types from openapi.json
```

New EF migration:
`dotnet ef migrations add <Name> --project src/Bloom.Infrastructure --startup-project src/Bloom.Main --context PostgresDomainDbContext`
(the integration suite fails if the model changed without one **(tested)**).

## Guardrails

- **Warnings are errors** (`Directory.Build.props`: nullable, .NET analyzers at `latest-recommended`, code style).
  Rules that don't fit are switched off in `.editorconfig` with a reason; prefer fixing over suppressing.
- **Formatting**: `.editorconfig` is the source of truth (LF line endings, pinned in `.gitattributes`).
  `dotnet format` fixes C#; CI runs `dotnet format --verify-no-changes`.
- **Git hooks** (`lefthook.yml`, installed by `npm install` in `frontend/bloom`): pre-commit formats staged C#,
  lints staged TS and scans for secrets (gitleaks, if installed); pre-push runs `verify.mjs --quick` (only the side you
  changed). CI runs everything again, so don't skip hooks to "save time".
- **API contract** **(tested)**: `frontend/bloom/openapi.json` must match what the API serves (`OpenApiContractTests`).
  The TypeScript in `api.gen.ts` is generated from it, and `api.contract.ts` makes `npm run build` fail when a
  handwritten type (declared in its feature's `api.ts`/`types.ts`, or `apiShared.ts`) no longer matches its schema. After an API change:
  `UPDATE_OPENAPI=1 dotnet test tests/IntegrationTests --filter OpenApiContractTests`, then `npm run api:types`.
- **Request validation** **(tested: `ApiValidationTests`)**: DataAnnotations on requests are enforced. `AddValidation()`
  is called from Infrastructure (`WebApi/RequestValidation.cs`) because the generator only sees endpoints in its own
  project. On `[AsParameters]` records put validation attributes on the property (`[property: Range(1, 12)]`).
  A `Range` with string bounds (`typeof(decimal)`, …) sets `ParseLimitsInInvariantCulture` and
  `ConvertValueInInvariantCulture`, or it breaks on decimal-comma machines **(tested: `RequestValidationTests`)**.
- **Dead code**: knip with a baseline; new unused files/exports/dependencies fail CI. Shrink the baseline when you
  delete dead code (`npm run knip:baseline`).
- **Secrets**: gitleaks in CI on every push; allowances in `.gitleaks.toml`.
- **Issues and PRs** use the templates in `.github/`: description, acceptance criteria (Given/When/Then), out of scope,
  and the definition of done below. Build what the acceptance criteria say; leave out-of-scope items alone.
- **Devcontainer** (`.devcontainer/`): .NET 10, Node 22, Docker-in-Docker, gitleaks and the hooks, ready to go.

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
- **One use case per file, named after it** (screaming architecture: the folders read as what Bloom does):
  `Application/<Feature>/<UseCase>.cs` holds the use case and its Input/Output records; likewise one controller per
  file, `WebApi/Controllers/<Feature>/<Name>Controller.cs`, with its request records. **(tested: `UseCaseTests.cs`)**
- Register in the composition root: use cases in `Main/Modules/Application/Module.cs`, adapters in their own module
  (`Main/Modules/<Adapter>/Module.cs`), each feature maps its endpoints in `Controllers/<Feature>/<Feature>Endpoints.cs` (called from `Infrastructure/WebApi/Routes.cs`).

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
- GPS files sit inside the exercises JSON and are megabytes each: read workouts through
  `LoggedWorkoutsWithoutTracks(kinds)` (or project the columns you need) unless the file itself is the point.
- Every read of logged workouts names its `WorkoutKinds`; `Workout` unless everyday activity should count too **(tested: `LoggedWorkoutReadTests`)**.

### Decisions
`docs/adr/` holds decisions that stand. Read them before proposing a feature; `0001`: no live session mode.

### Feature notes (read the one you need)
Feature-specific rules live in `.agents/docs/`, so they're only loaded when you work on that area:
- `routes-and-zones.md`: GPX/TCX/FIT processing (`ActivityRoute`, `WorkoutRouteSync`, backfill), heart-rate zones, best efforts.
- `logging.md`: offline outbox and client ids, supersets/circuits (`ExerciseGroup`), bodyweight exercises (total load).
- `training-load.md`: the Load tab (fitness, fatigue, form, TRIMP) and the `/methods` page.
- `goals.md`: goals are evaluated on read; reached dates follow the data.
- `predictions.md`: race times, lift projections and goal dates (Riegel, the trend fit, backtests).
- `levels.md`: Beginner to Elite under a PR or best time, and where the figures come from.
- `insights.md`: the insight engine (what goes together with performance) and its statistics.
- `lasting-changes.md`: marking on a graph where a health number moved and stayed there, and its false-alarm rates.
- `overlays.md`: a second metric behind a graph ("Compare with"), and adding a new metric to it.
- `experiments.md`: try it yourself, an n-of-1 experiment with randomly assigned sessions (design, not built).
- `nutrition.md`: food log and the expenditure estimate.
- `hybrid-plans.md`: cardio days in plans, the +10% cap, races as plan end and goal, carb loading.
- `races.md`: the race page, results, hill pacing, plans built from your own data, triathlons, what Bloom proposes on a plan.
- `readiness.md`: HRV, resting heart rate and sleep against a personal baseline; the check-in and suggested weights.
- `sick-days.md`: sick periods: baselines, streaks, picking a program up again, the line above graphs.
- `injuries.md`: injuries: the exercises to avoid, flags and swaps, what they're left out of.
- `auth-and-integrations.md`: signing up and in, password resets and rate limits, personal access tokens and scopes, webhooks, email, scheduled jobs (`IScheduledJob`),
  adding a health data source.

## Feature toggles **(tested)**

Every user-facing feature declares in its issue which setting turns it off and its default ("Toggle and default"
in the feature template), or why it has none. Settings live in `UserPreferences` (Domain, with `PreferenceChanges`
for partial updates) and come in kinds:
- **Modules** (`modules.*`): a whole area (cardio, health data, nutrition, …). Off hides its pages, links and cards.
- **Feedback** (`feedback.*`): annotations Bloom adds to your data (insights, predictions, placeholders, …).
- **Prompts** (`prompts.*`): questions around a session, `Always` / `TemplateSessionsOnly` / `Never`.
- **Logging aids**, **notifications** (opt-in for emails), **privacy**.

Rules: **off = hidden + no background work** (jobs, imports and emails check the setting too), and **off never deletes
data**; turning it back on shows everything again. A page whose module is off shows `ModuleOffPage`.
In the frontend use `useFeature(module)` / `usePreferences()`; add the setting to `features/settings/registry.ts`, its place to `subjects.ts` (one page per subject; `settingPath(key)` links to it)
(with `available: false` until the feature exists) and to `defaults.ts`.
Enforced by: `UserPreferencesTests` (every setting has a default and `Apply` honours it), `registry.test.ts` (every
setting has exactly one settings entry; the agreed defaults), and the `phone-all-off` / `desktop-all-off` e2e projects
that run every route as a user with everything off.

## Frontend UI/UX rules

### Layout and breakpoints **(tested)**
- Desktop-first: base styles target wide screens, `@media (max-width: …)` narrows them. No `min-width` queries.
- Only the scale in `src/utils/breakpoints.ts`: **480 · 640 · 768 · 1024 · 1300 · 1500** (`breakpoints.test.ts`).
  768 is where the sidebar becomes the bottom nav and controls become thumb-sized.
- At every viewport (320 → 1920) no page scrolls sideways, nothing sticks out of the screen unless it's inside a
  container that scrolls/clips on purpose, and text is never cut without an ellipsis (`e2e/layout.spec.ts`; feature interactions in `e2e/<feature>.spec.ts`).
  Wide content (tables, sheets, code) goes in an `overflow-x: auto` wrapper.
- Use `rem` for sizes, the CSS custom properties in `shared.css` (`--text-*`, `--radius-*`,
  colours) and the shared button system in `screen.css`. Don't hard-code colours or sizes in components.
- The root font size is the browser's times the **Display size** (`utils/displaySize.ts`): picked once from the screen,
  then the user's, per device. It never follows the window, or browser zoom stops working. So 1rem isn't always 16px: in TypeScript never divide by 16,
  use `useRootScale()`; a chart drawn as SVG uses `useChartBox` + `chartFrame` (`components/charts/chartBox.ts`).

### Text and languages **(tested: `i18n.test.ts`)**
- Text the user reads goes through `t("English text")` (`src/i18n`); the English is the key. Add the Dutch, French and
  German line to `src/i18n/locales/*.json` in the same change. Data kept as constants (nav, settings) is translated
  where it's shown. Dates use `locale()`, never a hard-coded `"en-GB"`.
- Words written straight into JSX, a spoken or hover attribute or a toast fail `hardcodedText.test.ts`; wrap them.
  Plurals use `tn(n, "{count} set", "{count} sets")`. Only names, units and what is typed as written stay English.

### Touch and accessibility **(tested: axe-core WCAG 2.2 AA + custom checks)**
- On touch screens every text field and select is at least 16px, or iOS Safari zooms into it (`components.css`).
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

### Fetching data
- A list the app shares between pages and keeps offline: a cached `get…()`/`peek…()` pair in the feature `api.ts`
  (`getLogs`); every write there calls its `forget…()`.
- Numbers or a graph for one page or range: `useLoad` (`features/insights/metric/useLoad.ts`).
- Don't add another caching mechanism.

### Adding a page
Add it to `App.tsx` **and** `e2e/routes.ts` so the layout suite covers it at every viewport.

### Building UI
Follow `.agents/skills/bloom-ui/SKILL.md` (how to work) and `RULES.md` (the design system: kit components, pill buttons, no hairlines, little text) before changing anything in `frontend/bloom/src`: work live in the built-in
browser on the dev server (look, change, look again until it's right) at phone/tablet/desktop and dark mode, size
features by their weight, popups (bottom sheet on phones, anchored popover wider), and the known CSS gotchas.
Tests and `verify.mjs` run once at the very end, after the user approved the look and asked for them.

## Definition of done
**CI on the PR is the full gate** (every check, the e2e suite at every viewport). Locally, check what you touched and
don't rerun suites that can't have changed: that's where the time goes.
1. While working: run only the tests for what you changed (`dotnet test tests/UnitTests --filter <Name>`,
   `npx vitest run src/features/<feature>`, `npm run e2e -- -g "<describe>" --project=desktop`). Fix a failure and rerun
   **that** test, not the whole suite.
2. Before committing: `node scripts/verify.mjs` once (`--e2e` when the UI changed: phone + desktop), with Docker running so
   the integration tests run. It only checks the side(s) you touched and runs them in parallel. Once it's green, commit;
   for a follow-up change, rerun that change's tests instead of all of verify.
   **UI work:** not after every step or feedback round; only once, at the very end, when the user asks for it.
3. UI changed → the user approved it live in the browser at phone, tablet and desktop before any test run.
4. The issue's acceptance criteria are each covered by a test; nothing from "out of scope" slipped in.
5. New rule worth keeping? Encode it as a test (architecture/breakpoint/e2e) and mention it here.
6. Small follow-up fixes (typo, style tweak, one-line bug): the relevant test or a type check, commit, push. CI catches the rest.

## Working as a subagent (keep it lean)
- **No progress updates.** Don't send "still running" / "verify is on step X" messages or set progress monitors; run long
  commands in the foreground (or wait silently) and report once, at the end.
- **Short final report, at most ~150 words**: the commit hash, what's done, what's not verified or not done, and anything
  surprising the next person must know. No file-by-file tour or pasted logs; the diff and the commit message hold that.
- **Read only what you need**: the `.agents/docs/` note for your area, the spec file for your feature
  (`e2e/<feature>.spec.ts`), and `grep` before opening big files. Never read generated files (`openapi.json`,
  `api.gen.ts`, migration `*.Designer.cs`); read the C# request/response records instead, and regenerate with the commands above.

## Reviewer agents
- `.agents/agents/architecture-reviewer.md`: backend diffs against the rules above.
- `.agents/agents/ui-reviewer.md`: UI diffs against the UI/UX rules, using the e2e report; also the critic in the
  design loop.
- `.agents/agents/ui-designer.md`: builds a screen from a brief and the reviewer's findings. The two run in rounds
  per `.agents/skills/ui-design-loop/SKILL.md` (with `shots.mjs` for exact-size screenshots), only when the user asks for it.
