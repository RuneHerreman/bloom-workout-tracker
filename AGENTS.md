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
  The TypeScript in `api.gen.ts` is generated from it, and `apiTypes.contract.ts` makes `npm run build` fail when a
  handwritten type in `apiTypes.ts` no longer matches its schema. After an API change:
  `UPDATE_OPENAPI=1 dotnet test tests/IntegrationTests --filter OpenApiContractTests`, then `npm run api:types`.
- **Request validation** **(tested: `ApiValidationTests`)**: DataAnnotations on requests are enforced. `AddValidation()`
  is called from Infrastructure (`WebApi/RequestValidation.cs`) because the generator only sees endpoints in its own
  project. On `[AsParameters]` records put validation attributes on the property (`[property: Range(1, 12)]`).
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
  (`Main/Modules/<Adapter>/Module.cs`), routes in `Infrastructure/WebApi/Routes.cs`.

### DDD building blocks **(tested: `DomainModelTests.cs`)**
- **Aggregates** derive from `AggregateRoot<TId>` and are the unit of persistence; each has an `I<Aggregate>Repository`.
  Child entities (`Entity<TId>`) are only reached through their root; repositories never return them.
- **Entities** change through behaviour methods that enforce invariants; no public setters.
- **Value objects** are records deriving `ValueObject` in `<Aggregate>.ValueObjects`, immutable, with private
  constructors and a validating static `Create(...)`.
- **Domain events** implement `IDomainEvent` (via `BaseDomainEvent`), live in `<Aggregate>.DomainEvents`, are immutable,
  and are raised with `RaiseDomainEvent`; EF publishes them after save.
- **Supersets and circuits**: `TemplateExercise` and `LoggedExercise` carry an optional `ExerciseGroup` (letter + position,
  A1/A2). `ExerciseGroups.EnsureValid` runs in both aggregates: a group is a run of neighbouring exercises, at least two,
  positions 1..n in exercise order **(tested: `ExerciseGroupTests`)**. The frontend keeps lists valid with
  `utils/exerciseGroups.ts` (`normalizeGroups`); in the logger, Enter on a set's last cell follows the group.
- Writes go through repositories + `IUnitOfWork.Do()`. Reads for screens can go through query ports
  (`I…Query` → `QueryDbContext` + `*Data` records); integration tests check both sides map the same tables.

### Personal access tokens **(tested: `AccessTokenTests`, `AccessTokenAuthTests`)**
- `Authorization: Bearer bloom_pat_…` signs a request in as the token's owner (`Infrastructure/Auth/AccessTokenAuthentication.cs`);
  anything else goes to the cookie/JWT session. Only a SHA-256 of the secret is stored.
- `RequireAuthorization()` also checks a token's scope: GET/HEAD need `read`, other methods `write`. An endpoint for
  something narrower says so with `.RequireScope("ingest:write")`. Account-critical endpoints (managing tokens,
  password, deleting the account) are `.SessionOnly()`: no token may call them, whatever its scopes.

### Webhooks (third-party callbacks) **(tested: `WebhookTests`)**
- Provider callbacks live under `/webhooks/<provider>` (never `/api`): that prefix is the only thing the deployment
  exposes to the internet (README, "Public webhooks"). They are anonymous, so the group is rate limited and kept out of
  OpenAPI; verify tokens/subscription ids in the adapter/use case, and re-fetch from the provider instead of trusting payloads.
- Answer within the provider's deadline and hand work to a background inbox port (see `IStravaEventInbox`); a provider
  adapter builds its callback URL from `WebhookOptions.PublicBaseUrl`. Name such ports `*Inbox`, not `*Queue` (CA1711).

### Email and scheduled jobs **(tested: `LayerDependencyTests`, `AdapterTests`, `ScheduledJobHostTests`)**
- Anything that mails goes through `IEmailSender` (port); the MailKit adapter is `Infrastructure/Emailing`. MailKit/MimeKit
  never appear in Domain or Application. Not configured = log a warning and skip (`Send` returns false), never fail the
  request; only a deliberate "send a test" action reports `EmailNotConfiguredException` (409).
- Build messages with `EmailTemplate` (HTML + text, `{{placeholders}}`, values HTML-encoded in the HTML body).
- Work on a schedule is an `IScheduledJob` (port, implemented in Application next to its use case) registered **scoped** in
  the composition root; `ScheduledJobHost` runs it in its own scope when `NextRunAfter` has passed. Due times are in
  memory, so a job makes its own work idempotent. Jobs must also honour the feature toggle (off = no background work).
- Feature folders named `Email` clash with the `Email` value object, so the namespaces are `Emailing`.

### Routes (GPX/TCX processed on the server) **(tested: `RouteAnalyzerTests`, `WorkoutRoutesTests`, `RouteTests`)**
- A workout's GPX/TCX stays on `LoggedExercise.GpxData` (the original, for download). What Bloom derives from it lives in
  its own table, `ActivityRoute` (one per workout; a route is addressed by its **workout id**): summary stats, resampled
  streams (jsonb, columnar, at most 1000 samples, same index = same moment) and a Douglas-Peucker polyline (Google encoded, at most 200 points).
- Every path that saves a workout (create, update, import, Strava) calls `WorkoutRouteSync.Sync(uow, workout)` before it
  commits, so the route is stored in the same transaction. A corrupt file never fails the save: the route is stored as
  `Unprocessable` with the reason. Same file + same `ActivityRoute.CurrentVersion` = nothing to do (idempotent).
  Change what processing stores? Bump `CurrentVersion`; `BackfillRoutes` (an `IScheduledJob`) rebuilds older routes.
- Cardio & routes module off = no processing at save time and the backfill skips the user; a stale route is dropped (it is
  derived data), the workout and its file never are.
- The distance, elevation gain and elapsed-time maths deliberately equals `frontend/bloom/src/features/logbook/gpxUtils.ts`;
  `tests/Fixtures/run-with-hr.gpx` is run through both (`RouteAnalyzerTests`, `gpxFixture.test.ts`) and must give the same numbers.
- Read side: `GET /api/routes/{workoutId}/streams` and `GET /api/routes/polylines?from&to&sport`.
- **Heart-rate zones** **(tested: `ZoneTimeTests`, `HeartRateZonesTests`, `zones.test.ts`)**: `User.HeartRateZones` (value object: method,
  figures, the four upper bounds; jsonb) is set through `/api/users/me/heart-rate-zones`. Time in zone is stored per route
  (`ActivityRoute.ZoneTimes`: moving seconds per zone, scaled to add up to moving time, with the bounds' fingerprint).
  Saved at workout save time, and `RecalculateZoneTimes` (an `IScheduledJob`, module-aware) recounts every route whose
  fingerprint differs from the user's zones; `GetRouteStreams` counts on the spot when the stored one is stale, never writing.
  Zone colours live in `--zone-1..5` (`shared.css`) and `features/zones/zones.ts` (`zoneColour`, `zoneColourVar`, `zoneOf`); a test keeps them equal.

### Expenditure estimate **(tested: `ExpenditureTests`, `ExpenditureUseCaseTests`, `WeightTrendTests`, `bodyMath.test.ts`)**
- The maths is one pure module, `Application/Nutrition/Expenditure.cs`: formula start (the macro calculator's numbers),
  then each day a blend toward intake − weight slope × 7700 over 21 days, capped at 50 kcal/day. Only **complete** food
  days count. The weight trend is `Application/Body/WeightTrend.cs`, a port of `bodyMath.ts`; both run
  `tests/Fixtures/weight-trend.json` (generated from the TypeScript), so the chart and the estimate can't drift apart.
- Every path that changes a food day or a weigh-in calls `ExpenditureSync.MarkStale(uow, userId)` before it commits;
  `RecalculateExpenditure` (an `IScheduledJob`, toggle-aware) stores the daily estimates for stale users and nightly.
  `GET /api/food/expenditure` works it out on the spot with the same maths and never writes.

### Adding a health data source
Follow `.agents/skills/add-health-data-source/SKILL.md`. Short version: domain model first (source-agnostic),
port in `Contracts/Ports`, adapter in `Infrastructure/<Source>`, mapping in Application, module in Main,
idempotent imports via `ExternalId`, tokens encrypted at rest (see `StravaConnectionConfiguration`).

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
In the frontend use `useFeature(module)` / `usePreferences()`; add the setting to `features/settings/registry.ts`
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

### Offline logging **(tested: `outboxCore.test.ts`, `offlineCache.test.ts`, `OfflineSyncApiTests`, e2e "offline logging")**
- A finished draft is saved to the **outbox** (IndexedDB, `src/offline/offlineStore.ts`, `features/logbook/outbox*.ts`) before
  any request is made, then sent. Online it syncs at once; offline it stays as "Saved on device" and is replayed when the
  connection is back (`online` event, tab visible, every 30 s, app start, and Background Sync via `public/sw-sync.js` where
  the browser has it: Chromium only). A session the server refuses for good (4xx) is marked "Couldn't sync", never dropped.
- Every create carries a **client id** (`CreateLoggedWorkoutBody.ClientId`, unique per user in `LoggedWorkouts`). The use case
  returns the existing workout for a repeated id, so a retried or doubly replayed sync never duplicates a session. Keep
  new write endpoints that the outbox may replay idempotent the same way.
- Exercises, templates, past logs (without GPX), the user and the settings are cached on the device after each successful
  fetch (`offlineCache.withFallback`) and served when the server can't be reached, so a cold start offline still has
  placeholders. The cache is cleared on login and logout.
- Out of scope, by design: editing templates offline; editing or deleting saved logs offline; conflicts between two devices
  (the last write wins, there is no merge). Sessions waiting to sync are read-only and can be discarded.
- The service worker only exists in production builds; the e2e suite runs on the dev server, so it covers the app logic
  (offline via `context.setOffline` and aborted API routes), not the service-worker replay.

### Adding a page
Add it to `App.tsx` **and** `e2e/routes.ts` so the layout suite covers it at every viewport.

### Building UI
Follow `.agents/skills/bloom-ui/SKILL.md` before changing anything in `frontend/bloom/src`: check on the dev server
at phone/tablet/desktop and dark mode, size features by their weight, popups (bottom sheet on phones, anchored
popover wider), and the known CSS gotchas.

## Definition of done
**CI on the PR is the full gate** (every check, the e2e suite at every viewport). Locally, check what you touched and
don't rerun suites that can't have changed: that's where the time goes.
1. While working: run only the tests for what you changed (`dotnet test tests/UnitTests --filter <Name>`,
   `npx vitest run src/features/<feature>`, `npm run e2e -- -g "<describe>" --project=desktop`). Fix a failure and rerun
   **that** test, not the whole suite.
2. Before committing: `node scripts/verify.mjs` once (`--e2e` when the UI changed: phone + desktop), with Docker running so
   the integration tests run. It only checks the side(s) you touched and runs them in parallel. Once it's green, commit;
   for a follow-up change, rerun that change's tests instead of all of verify.
3. UI changed → look at the phone, tablet and desktop screenshots (`npm run e2e:report`, or a quick `--project=tablet` run).
4. The issue's acceptance criteria are each covered by a test; nothing from "out of scope" slipped in.
5. New rule worth keeping? Encode it as a test (architecture/breakpoint/e2e) and mention it here.
6. Small follow-up fixes (typo, style tweak, one-line bug): the relevant test or a type check, commit, push. CI catches the rest.

## Reviewer agents
- `.agents/agents/architecture-reviewer.md`: backend diffs against the rules above.
- `.agents/agents/ui-reviewer.md`: UI diffs against the UI/UX rules, using the e2e report.
