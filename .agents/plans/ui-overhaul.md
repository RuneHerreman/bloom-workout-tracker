# Plan: Bloom UI overhaul (branch `ui/overhaul`)

For: Sonnet, working alone in the Claude desktop app with the built-in browser.
Branch: `ui/overhaul` (already created off `origin/main`). Work only on this branch.

The rules in `AGENTS.md` and `.agents/skills/bloom-ui/SKILL.md` apply to all of this. Read both before phase 1.
Where this plan and those files disagree, **this plan wins** for this branch (the user decided these points).
When something is not decided here, **ask the user**. Don't guess on layout.

---

## 0. Ground rules

### How to work
- **The live loop is the method.** For every UI change: edit, then screenshot in the built-in browser and `zoom` into the
  changed component. Check computed sizes and overflow with `javascript_tool`. Fix it and look again.
  Check every change at **phone (375×812), tablet (768×1024 and 1024×768), desktop (1440×900) and dark mode**.
  Reset to `preset: "desktop"` when done.
- **One phase at a time.** At the end of each phase, send the user screenshots (`SendUserFile`) at phone, tablet and
  desktop, plus dark mode, and **wait for their OK**. Their feedback starts another round of the same phase.
- **Git, per phase:** file a GitHub issue first, using `.github/ISSUE_TEMPLATE/feature.yml`. Fill in description,
  Given/When/Then acceptance criteria, out of scope, and "Toggle and default". Make **one commit per issue**
  (`feat(ui): …` / `style: …` / `fix: …`, referencing `#<issue>`), pushed after the user approves.
  Open **one PR** for the whole branch at the end.
  **Never add `Co-Authored-By` or any Claude/AI attribution to commits, issues or PRs.**
- **Tests:** while working, run only the type check and lint (`npm run build`, `npm run lint`) and the unit tests of what
  you touched (`npx vitest run src/features/<feature>`, `dotnet test tests/UnitTests --filter <Name>`).
  Don't run e2e or `verify.mjs` between phases. That happens once, in phase 13.
- **Acceptance criteria get tests.** Pure logic gets vitest (parser, grouping, snapping, cache). API changes get unit and
  integration tests. UI interactions get `e2e/<feature>.spec.ts` (written in phase 13, run once).
- **Tokens only.** No hard-coded colours or sizes. Use the `rem` and `--*` tokens in `shared.css`. Breakpoints come only
  from **480 · 640 · 768 · 1024 · 1300 · 1500**, written desktop-first as `max-width` queries.
- **Feature toggles:** any new user-facing behaviour gets a setting in `UserPreferences` + `registry.ts` + `defaults.ts`
  (see AGENTS.md "Feature toggles"), or a stated reason why it has none. The ones decided here are listed per phase.

### Reuse first: one component, used everywhere
The goal of this overhaul is a **cohesive** UI: the same thing looks and behaves the same on every page.
- Before writing any markup, check `src/components/ui/` (phase 1) and `src/components/general/` for a component that
  already does it. Use it, or extend it with a prop or variant. Never copy its markup or CSS into a feature.
- If two features need the same thing (a card, a header, a list row, a stat, a link with a chevron, a popup, a chip, an
  empty state, a skeleton), it becomes a shared component in `components/ui/` and **both** features switch to it in the
  same commit.
- Feature CSS may only do **layout** (grid placement, widths) for shared components. It never restyles them (no colours,
  radii, shadows, paddings or fonts in feature CSS for a shared component). If a variant is needed, add it to the
  component.
- Each phase ends with a short "reuse check" in the issue: which old one-off components or classes were replaced, and
  which are deleted. Delete the old ones (knip will tell you) and shrink `knip-baseline.json`.
- New shared components get an entry in the `/dev/ui` gallery in the same commit.

### Icons, never text glyphs
No Unicode arrows or chevrons in rendered UI: no `→ ← › ‹ » « ↗ ↘` in JSX text or CSS `content`. Use **lucide-react**
icons (`ChevronRight`, `ChevronLeft`, `ArrowRight`, `ArrowUpRight`, …) at the shared sizes, `aria-hidden`, with the
link text giving the accessible name.
- "See more" links always use the existing `components/general/MoreLink.tsx` (text + `ChevronRight`). Move it to
  `components/ui/` in phase 1.
- Known offender: `features/dashboard/components/GoalsWidget.tsx:26` renders `Goals →` as a plain `Link` with a text
  arrow. Switch it to `MoreLink`.
- In phase 1, grep `frontend/bloom/src` for `[→←›‹»«↗↘]` (about 45 hits in 33 files). Most are in code comments and
  tests, which is fine; leave those. Replace every one that reaches the screen: JSX text, template strings shown to
  the user (e.g. `goalText.ts`, `review/format.ts`, `insights/pages/shared.ts`), and CSS `content:` (`import.css`,
  `logbook.css`, `templates.css`). For value changes ("80 → 85 kg"), use a small inline `ArrowRight` icon component
  (`ui/InlineArrow.tsx`) instead of the glyph. Add a vitest that fails if a `.tsx`/`.css` file under `src/` has one of
  these glyphs outside a comment.

### Environment (do this first)
1. Docker Desktop must be running.
2. `config/local-run/.local.env` must exist with `ASPNETCORE_ENVIRONMENT=Development`. That is what makes the API seed
   the test user. If the file is missing or says otherwise, **stop and ask the user**. Never print its values.
3. Start the stack, built from this branch:
   `docker compose -f config/local-run/docker-compose.yml up -d --build`
   (API on 127.0.0.1:5080, frontend container on 8000; ignore 8000).
   After **any backend change**, rebuild the API image: `docker compose -f config/local-run/docker-compose.yml up -d --build bloom-api`.
4. `frontend/bloom/.env` should point Vite at `http://localhost:5080/api/` (see `.env.example`).
5. `.claude/launch.json` is git-ignored and may be missing. If it is, create it:
   `{"version":"0.0.1","configurations":[{"name":"bloom-frontend","runtimeExecutable":"npm","runtimeArgs":["run","dev","--prefix","frontend/bloom"],"port":5173}]}`
   Then `preview_start {name: "bloom-frontend"}`. Leave it running.
6. Log in in the built-in browser as the **seeded development user**. The email and password are in
   `src/Bloom.Infrastructure/Persistence/EntityFramework/Seeders/DomainDbSeeder.cs` (`SeedUsers`).
   **Saving is allowed for this user**: create, edit and delete its logs, foods and weigh-ins to produce empty and full
   states. Never touch any other account on this stack.

---

## 1. Foundations: tokens and the component library

Goal: one set of shared components in the **dashboard style** (white card, soft `--shadow-widget`, no border,
title + muted subtitle, content), used by every page after this.

### Tokens (`src/assets/css/shared.css`)
- Spacing scale:
  - `--card-pad: 1.25rem` (1rem at ≤768)
  - `--grid-gap: 1rem` (0.75rem at ≤768)
  - `--section-gap: 2rem` (1.5rem at ≤768)
  - `--card-inset` (same as `--card-pad`), used for header actions.
- Page widths:
  - `--page-wide: ~78rem` (≈1250px, centred) for grids, dashboards and split views.
  - `--page-reading: ~47.5rem` (≈760px, centred) for metric detail, settings and docs.
- **Serif is allowed in only three places:**
  - the page title in the top header ("Dashboard", "Logbook");
  - section titles ("Training", "Body", "Route", "Analysis");
  - big content titles (the log name in the logbook, metric page titles like "Macros" or "Bench Press").

  **Everything else is sans:** dialog titles (e.g. "Add exercise"), menus, popovers, tabs, stat numbers (including the
  GPX stat strip "19.72 km", "4:24:31"), tooltips and legends. Grep every `var(--serif)` (about 30 uses in 16 files)
  and remove the ones outside those three places.
- Descenders: no line-height below `1.2` on text that can contain g/j/p/q/y, and no `overflow: hidden` on a single-line
  label without `text-overflow: ellipsis` and enough line-height. This fixes the clipped "g" in "Training" and in
  chart labels.

### Components (`src/components/ui/`, one file each, styles in `ui.css`)

| Component | What |
|---|---|
| `PageHeader` | Serif page title, optional subtitle, optional **back button left of the title** (lucide `ChevronLeft`, ≥24px hit box, 44px on coarse pointers, `aria-label="Back to <x>"`), and actions on the right. Replaces the "< Insights" text link above titles everywhere. |
| `SectionHeader` | Serif section title, optional `MoreLink` on the right ("Logbook" + chevron icon), and a **1px faint hairline under it** (`--border`, not green). Used for every page's section titles. |
| `Card` | The dashboard card. Props: `as` (div/Link/button), `padding` (default `--card-pad`), `interactive`. No border; `--shadow-widget`; `--radius-*` token. |
| `CardHeader` | Sans title (`--text-md`, 600) + muted subtitle. **No hairline under it.** An optional action slot sits at `--card-inset` from the top/right edges, centred on the title's first line, never in the corner curve. The same rule applies to dialog close buttons. |
| `MetricTile` | Move `features/dashboard/components/MetricCard.tsx` here. Same anatomy (title, period, fixed-height chart box, hairline, value + unit, chevron). The **footer hairline is the only hairline** in a card. Add a `loading` state (see `Skeleton`) and a `compact` variant. |
| `TileGrid` | Auto-fill grid of tiles with **equal-height rows** (footer pinned to the bottom). 4 columns on wide screens, 3 at ≤1300, 2 at ≤1024, and **2 on phones** (≤480, compact tile variant), never 1. |
| `StatGrid` | Label + value pairs in an auto-fit grid (`repeat(auto-fit, minmax(9rem, 1fr))`) so a row is never half empty. It can take named groups ("Duration", "Stages") with a small sans group label. |
| `Legend` | Swatches **in one row, next to each other**, wrapping on narrow widths. The description per item goes in an `InfoHint`, not in a stacked list. A dashed-line swatch is available for targets. |
| `ChartReadout` | Fixed-height header row of a chart: label on the left; on the right the at-rest value ("avg 14:50 /km") that **swaps in place** to the hovered value. Tabular numbers, `min-height` reserved, never grows. |
| `Skeleton` | Extend `components/general/Skeleton.tsx` with `SkeletonText`, `SkeletonChart(height)`, `SkeletonTile` (same height as the real `MetricTile`). Shimmer off under `prefers-reduced-motion`. Show only after ~200ms (no flash on fast loads). |
| `Sheet` | One popup primitive: a **bottom sheet at ≤768** (built on `OverlayComponent`) and an anchored popover above that. Follow bloom-ui §3: caret, `--shadow-sm` + 1px border, `useFocusTrap`, closes on Escape and on an outside click, flips above when there's no room, repositions on scroll and resize. **Every popup in the app moves onto this**: info hints, filters, legends' info, add exercise, effort. |
| `ListCard` | A list where every row is its own small card with a gap between rows. No hairlines between rows (add-food list, add-exercise list). |
| `Chip`, `Segmented` | Unify the existing filter chips and `Segmented.tsx` (range picker 1W…All, Food/Day) into one look. |

### Dev gallery
- Route `/dev/ui`, registered **only when `import.meta.env.DEV`**, so it is not in production builds.
- It renders each component in every state: empty, loading, filled, long text, hover/focus, with and without actions,
  in light and dark (a theme toggle on the page).
- Check `playwright.config.ts`. If the e2e frontend runs in dev mode, add `/dev/ui` to `e2e/routes.ts` too, so the
  layout suite covers it.
- knip: the gallery must import every `ui/` component, so none are flagged as unused.

**Acceptance (examples):**
- *Given* any page, *when* rendered, *then* serif is used only for the page title, section titles and big content titles.
- *Given* a card with a header action, *then* the action's right edge is `--card-inset` from the card's right edge.

**Toggle:** none (visual only).

---

## 2. Charts (`components/charts/TimeChart.tsx`, `components/viz/*`, activity charts)

- **Stacked bars round only the outer ends.** The top segment rounds its top corners. The middle segments and the bottom
  segment are square (the baseline stays square). A lone segment rounds only its top. Right now `bar(..., roundTop=false)`
  rounds the *bottom* of every lower segment, which is what makes the middle look odd (`TimeChart.tsx:148`). Keep the 2px gap.
- **Hover snaps to data.** The cursor line and the readout jump to the nearest point that has a value for the shown
  series. Empty days are never selected and never show "–". This lives in a pure function `nearestWithData(points, x, keys)`
  with vitest tests. It applies to keyboard arrow navigation too.
- **Readout never changes layout.** Every chart uses `ChartReadout`. The GPX analysis page (pace, elevation and cadence
  panels and the map sync) must not grow or shift on hover: measure the container height before and after hover with
  `javascript_tool`; they must be equal.
- **Legends** use `Legend` and sit **inside the chart card**, under the chart.
- No clipped descenders in axis labels or readouts (check "g", "kg", "avg").

**Acceptance:**
- *Given* a stacked macro bar, *then* only the topmost segment has rounded corners.
- *Given* hovering a day without data, *then* the readout shows the nearest day with data.
- *Given* hovering any GPX analysis chart, *then* the page height doesn't change.

**Toggle:** none.

---

## 3. Insights

### Backend: `GET /api/insights/overview`
- One use case, `GetInsightsOverview` (in `Application/Insights/`, one file), plus a query port if needed, a controller
  in `Controllers/Insights/`, and registration in the composition root.
- It returns **only what the index tiles draw**:
  - weekly training points (8 weeks: workouts, volume, average RIR);
  - monthly records (6 months);
  - the selected lift's sparkline and current e1RM;
  - the top 6 muscles' sets per week;
  - load fitness (8 weeks);
  - the last 30 days of weight trend points and the last 12 body-fat readings;
  - cardio (8 weeks) and the best-effort summary;
  - 7–14 days of health and food summaries;
  - the expenditure estimate.
- Sections whose module is off are **not computed** (off = no work). Feedback toggles are respected
  (expenditure estimate, etc.).
- Today it takes ~11 calls, including **all** body entries and **all** best efforts. The point of this endpoint is to stop
  that. Keep the response small.
- Steps: OpenAPI update (`UPDATE_OPENAPI=1 dotnet test tests/IntegrationTests --filter OpenApiContractTests`), then
  `npm run api:types`. Add unit tests for the use case and an integration test for the query.
- `useOverview.ts` switches to the single call.

### Frontend
- **Skeletons at final size.** Every tile shows its title and period immediately; the chart and value are `SkeletonTile`
  parts with the exact final heights. No blank white cards, and no height change when data lands
  (check the tile `getBoundingClientRect()` heights before and after).
- **Cache (stale-while-revalidate).** Keep the last overview in memory + `sessionStorage`, keyed by user id. Show it
  immediately on return, then refresh in the background. **Never show cached data as fresh after a write:** invalidate it
  when the user logs, edits or deletes anything that feeds it. Write the cache as a tiny shared helper
  (`utils/swrCache.ts`, vitest-tested) and reuse it for the dashboard (phase 5).
- **Section headers** use `SectionHeader` (with the faint hairline).
- **Metric detail pages** (`/insights/:metric`):
  - use the `--page-reading` width, **centred** (today it's stuck to the left);
  - `PageHeader` has back = Insights;
  - `Legend` sits inside the chart card;
  - the "Insights" block stays **its own card**, but becomes a `StatGrid` (no half-empty rows, no wasted space);
  - per-range data is cached for the session, so switching 1W → 1M → 1W doesn't refetch.

**Acceptance:**
- *Given* a slow network (throttle with `javascript_tool`, or delay in devtools), *when* opening `/insights`,
  *then* every tile shows a skeleton of its final height, and nothing below moves when data arrives.
- *Given* the overview was loaded once, *when* returning to `/insights`, *then* tiles render instantly from the cache.
- *Given* a module is off, *then* the overview neither computes nor returns that section.

**Toggle:** none (existing module toggles apply).

---

## 4. Sleep

### Backend
- Add **bedtime and wake time** (local, from `SleepSession` start/end + UTC offset) per night to the health/sleep read
  model and endpoint. Update the OpenAPI contract and types. Add tests.

### Sleep metric page
- Chart: **stacked stages per night** (deep / REM / light / awake) with an 8 h dashed target line. A night without stages
  falls back to a single total bar. Colours come from chart tokens, and the legend sits in the card.
- Stats as a grouped `StatGrid`:
  - **Duration:** average, highest, lowest, nights of 7h+.
  - **Stages:** deep, REM, light and awake averages + share %.
  - **Consistency:** average bedtime, average wake time, and their spread (± minutes).
- **Every sleep chart links to `/insights/sleep`:** the dashboard Sleep ring, the Today card's Sleep stat, and the
  readiness and recovery tiles.

**Acceptance:** Given/When/Then for the stacked chart fallback, the consistency numbers (vitest on the computation),
and each link.

**Toggle:** under the existing `healthData` module.

---

## 5. Dashboard

- Adopt `PageHeader`, `SectionHeader` (with the hairline), `Card`, `MetricTile`, `TileGrid` (2-up on phones).
- Add the SWR cache via `swrCache.ts`, invalidated on writes.
- Skeletons at final size for each widget (`TodayCard`, `UpNext`, tiles, habits).
- Align header icons per the `CardHeader` rule (e.g. the Goals link, now a `MoreLink`, sits at the card inset and on the title line).

**Toggle:** none.

---

## 6. Logbook

### Routing
- Add a `/logbook/:id` route (`App.tsx` + `e2e/routes.ts`).
- Opening a log from the sidebar list **replaces** the history entry while you are already on a log, so browser Back
  always leaves to `/logbook` (or the page you came from), never stepping through previously opened logs.
- On phones, Back from a log returns to the list.
- Reloading `/logbook/:id` reopens that log.
- Drafts and new logs keep working (today it uses `state.selectedLogId` and `DRAFT_ID`).

### Compact (read) mode
- Group **equal consecutive sets**: `3 × 8 · 60 kg`. Different sets show as `6 × 60 kg`, with **no "1 ×"**.
- One line per exercise, wrapping on phones.
- Pure function `groupSets()` with vitest tests (equal runs, mixed, bodyweight, cardio sets with distance/time, RIR ignored).

### Add exercise dialog
Restyle it to **match the add-food dialog**:
- sans title, round close button on the left (at the card inset);
- pill search at the top;
- chip filters in one horizontally scrolling row;
- results as a `ListCard` (cards, no hairlines);
- "Recently used" as a small section label;
- a **bottom sheet at ≤768**.

### GPX analysis page (`/activities/:id`)
- `PageHeader` with the back button **left of the title** (`ChevronLeft` icon, then "Hiking"), going back to the log it came from
  (or the logbook).
- The stat strip uses sans numbers.

**Acceptance:** Back behaviour, reload, grouping output and dialog layout at phone and desktop.

**Toggle:** none.

---

## 7. Quick-log and voice

Everything goes through `features/quicklog/`.

- **Looser grammar (parse.ts, vitest-first).** Accept:
  - `x` / `by` / `times` / `×`;
  - "3 sets of 8 at 80", "three sets of eight at eighty" (number words up to at least 100);
  - "bench 80 kilos for 8", "80 kg for 8 reps";
  - "rir 2", "2 in reserve";
  - **several exercises in one line**, split on " and " / ";" / newline ("bench 3x8 80 and curls 3x12 14").

  Units: kg/kilo(s)/lb(s)/pound(s), km/k/mile(s)/m. Keep reporting `unrecognized` spans.
  Write tests for every form above **before** changing the parser.
- **Live preview chips.** While typing, show under the field: the matched exercise name chip (or "new: …"), then one chip
  per set group (`3 × 8 · 80 kg`). Unknown parts get a wavy underline in the echo. "Add" adds them all.
- **Info popover.** An (i) `InfoHint` next to the field opens a `Sheet` with a grammar cheat-sheet. The examples are
  **tap-to-try**: tapping fills the field.
- **Voice (mic button).**
  - Uses the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and is shown **only when supported**.
  - Not shown in iOS home-screen PWAs, where it doesn't work. Feature-detect only; no user-agent sniffing.
  - Tap: listen → interim text in the field → final text runs through the same parser and preview. Nothing is added
    without pressing Add.
  - On phones the mic is a **44px thumb button** at the right of the field; on desktop it is a 32px icon button.
  - States: idle, listening (pulsing ring, off under reduced motion), error (permission denied / no speech) with a short
    message.
  - Language: the browser's language, falling back to `en-US`.
  - Privacy: the info sheet says that speech is processed by the browser vendor's service (Google/Apple). Use
    `processLocally` where available.

**Toggle:** new `loggingAids.voiceInput` (default **on**). It only takes effect when `loggingAids.quickLog` is on.
Add it to `registry.ts` + `defaults.ts` + the `UserPreferences` tests.

**Acceptance:** parser tests for every form; mic hidden when the API is missing; nothing added without Add.

---

## 8. Food

- **Barcode back in view:**
  - a scan icon button **inside the page's "Search for a food" bar** and inside the add-food dialog's search bar, opening
    the camera sheet directly;
  - **a "Scan" tab in the dialog again**: Search · Scan · Quick add · Library.

  Both are shown only when `canScanBarcodes()` is true. Then check on the user's phone (ask them to open it over HTTPS
  / Tailscale) and report whether it shows.
- **Add-food list:** rows become a `ListCard` (each food its own card, small gap, **no hairlines**). Do the same for
  "Picks for 14:00" and the search results.
- **Cache** the food library and the exercise catalog (IndexedDB or localStorage with a version / `updatedAt` check), so
  the add-food and add-exercise dialogs open instantly and then refresh.
- Restyle the food page with the phase 1 components (`PageHeader`, `Card`, `SectionHeader` where there are sections).
  The page stays full-width split (timeline + side panel).

**Toggle:** none (barcode is part of the nutrition module).

---

## 9. Google Health

- **Research first.** Read https://developers.google.com/health/data-types and the workouts / heart-rate pages. In the
  issue, list what Bloom could additionally import with the scopes it already has
  (`activity_and_fitness`, `sleep`, `health_metrics_and_measurements`; see
  `Infrastructure/GoogleHealth/GoogleHealthApiClient.cs`), e.g.:
  - heart-rate samples (≈5 s resolution);
  - exercise sessions with average heart rate;
  - distance, active energy, active zone minutes, weight, body fat.

  **Ask the user** which to build beyond the HR substitution below.
- **Heart rate for GPX without HR.**
  - Import `heart-rate` samples **only for the time windows of activities that have a route but no HR** (no bulk import
    of all samples).
  - Store them as the activity's HR stream, **marked as substituted** (source = Google Health).
  - Analysis, zones and training load use them. The activity page shows a small "Heart rate from Google Health" note.
  - Follow `.agents/docs/routes-and-zones.md` and `auth-and-integrations.md`, using a port + adapter + scheduled or
    on-demand sync.
  - Add tests: use case, adapter mapping, integration round-trip.
  - **Toggle:** new feedback setting `feedback.substituteHeartRate` (default on). It only takes effect while the
    `healthData` module is on. Off = no fetching and nothing shown; data that was already stored is kept.
- **Settings icon.** The Google Health connection card (`features/profile/GoogleHealthCard.tsx:90`) shows a plain "G".
  Replace it with a proper multi-colour Google "G" SVG, inline, following Google's brand guidance for sign-in style
  marks, at the same size as the Strava logo.

---

## 10. Restyle the remaining pages

Apply the phase 1 components (`PageHeader`, `SectionHeader` with the hairline, `Card`/`CardHeader` with no header
hairline, `StatGrid`, `ListCard`, `Sheet`, page widths) to every page below. The old "card title + subtitle + hairline
then data" pattern goes away.

| Pages | Width |
|---|---|
| Goals, Weekly review (`/review/week`), Year in review | wide |
| Templates, Leaderboard | wide |
| Profile / settings (all `/profile/:section` screens), Import, Docs/import, Methods | reading |
| Tools: 1RM calculator, Macro calculator | reading |

Do one page group per commit inside this phase's issue, with a user check per group.

---

## 11. HTTP caching (API)

- Add `ETag` + `Cache-Control: private, no-cache` to the **read** endpoints (GET) that the dashboard, insights and
  library use. That way repeat loads become 304s while the data **always revalidates**. Never serve stale data as current.
- Put it in the WebApi adapter (middleware or endpoint filter), not in use cases. Add a test that a second GET with
  `If-None-Match` returns 304, and that a write changes the ETag.

---

## 12. Mobile sweep

Check each changed page at 320, 375, 480, 640 and 768:
- **every popup is a bottom sheet at ≤768**;
- tiles are 2-up at ≤480;
- the mic is 44px;
- nothing scrolls sideways;
- touch targets are ≥24px (44px for primary actions).

Then dark mode on every page.

---

## 13. Final gate (only when the user asks)

1. Write or extend the e2e specs:
   - logbook routing and Back;
   - compact grouping;
   - quick-log preview and mic hidden when the API is missing;
   - barcode button visibility;
   - insights skeleton height;
   - chart hover snap;
   - sleep links.
2. `npm run knip` (shrink the baseline if dead code was deleted).
3. Run `node scripts/verify.mjs --all --e2e` once with Docker running, and fix what it reports.
4. Open one PR from `ui/overhaul` to `main` using the PR template. List the issues it closes, with screenshots at phone and
   desktop. No AI attribution lines.

---

## Not in scope
- New features beyond those listed: no new insight types and no new dashboard widgets.
- Changing the colour palette or the brand fonts themselves.
- Any Google Health import other than HR substitution, until the user picks from the phase 9 research.
- Native apps or Health Connect on Android.

## Ask the user when
- `.local.env` isn't in Development, or the stack doesn't come up;
- a page doesn't fit "wide" vs "reading";
- a component's look is unclear from the dashboard reference;
- after the phase 9 research;
- before every commit (their OK on the live look).
