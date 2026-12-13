---
name: bloom-ui
description: Build or change frontend UI in Bloom (pages, components, popups, settings, CSS) live in the built-in browser, on the kit in src/components/ui, following RULES.md. Use before writing or changing anything in frontend/bloom/src. Tests and verify run only at the very end, when the user asks for them.
---

# Build UI in Bloom

Read `RULES.md` (next to this file) first: it is the design system (kit components, pill buttons, no lines,
tight text, popups). This file is how to work. `AGENTS.md` ("Frontend UI/UX rules") adds the tested basics.

The usual failures: a one-off style instead of the kit, a small thing built big, too much text, lines between
everything, and "done" said before anyone looked at it on a real screen.

## 1. Work live in the built-in browser
- Start the dev server: `preview_start {name: "bloom-frontend"}` (Vite; `.env.development.local` points it at the
  API on 5080). Vite hot-reloads. **Leave it running.**
- 5080 is the user's own Docker stack. Only the seeded dev user's data may change (`DomainDbSeeder.cs`); never
  print `.local.env` values or credentials.
- The branch changed the API (a new field, a new limit)? The API on 5080 doesn't have it until it is rebuilt or
  restarted: say so instead of assuming the frontend is broken.
- Vite sometimes serves a half-written file ("does not provide an export named …"): `touch` the file and reload.
- The loop, per change:
  1. edit the code;
  2. look at it in the pane: `screenshot`, then `zoom` into what changed (a whole page hides misalignment);
  3. check what a screenshot can't show with `read_page`, `read_console_messages`, `javascript_tool`
     (computed styles, sizes, overflow);
  4. run the **self-review checklist** (§2) and fix what fails;
  5. send the user a screenshot and wait for their feedback; it starts the next round.
- Check every size: phone (`resize_window preset: "mobile"`), tablet (768 and 1024), desktop (1280–1440), then
  dark (`colorScheme: "dark"`). Reset to `preset: "desktop"` when done, unless the user picked a viewport.
- States: empty, filled, hover, focus, open, long text, error, and the user with every module off.
- Type check (`npx tsc -p tsconfig.app.json --noEmit`) and `eslint` on the touched folders are fine while working.

## 2. Self-review checklist (before showing anything)
- [ ] **Kit:** every button, input, select, menu, chip, tile and popup is a `components/ui` component. No new
      look-classes in feature CSS; a new variant has a `/dev/ui` gallery entry.
- [ ] **Shape:** all buttons are pills; icon-only buttons are circles; same action, same shape across the page.
- [ ] **Actions:** one green primary per view; dialog/card actions right-aligned, sized to their text.
- [ ] **No lines:** no hairline between rows, sections, list items or table rows. Space and tint instead.
- [ ] **Text:** nothing that only repeats the label; hints one line or behind ⓘ; muted text is `--ink-muted`.
- [ ] **Spacing:** label 4 px above its input; header rows (title + picker) have room before the content under them;
      nothing cramped against a card edge.
- [ ] **Weight:** small things inline; secondary actions in the ⋯ menu.
- [ ] **Sizes:** phone, tablet, desktop and dark looked at; no sideways scroll; text cut only with an ellipsis.
- [ ] **Popups:** open from their anchor on desktop, as a bottom sheet on a phone; not clipped by a card.

## 3. Ask before big changes
Moving things between pages, merging or splitting screens, changing what a flow does: ask first with
`AskUserQuestion`, 2–4 concrete options, the recommended one first, each with a one-line consequence. Style and
spacing fixes inside the agreed structure don't need asking.

**Grill the user, often.** Before building anything with more than one sensible look (a new component, a popup, a
row layout, where a control lives), research it online first: how well-made apps (Linear, Strava, Garmin Connect,
Apple Health, Stripe, Vercel, Material and Apple HIG) solve the same thing, and what that means for spacing, density
and flow. Then ask with `AskUserQuestion`, using `preview` mockups where looks differ, and say what the research
found. Asking one question too many is cheaper than a round of "this looks bad". Keep spacing generous: compact
tooltips, cramped tiles and tight popups are the most common complaint.

## 4. Known gotchas
- Fixed popovers are portalled to `document.body`: they don't inherit custom properties set on the tile, so set
  those on the popover too. An ancestor with `container-type` or `overflow: hidden` clips anything not portalled.
- `.button-component.grey` (legacy) brings `width: 100%` and a top margin; prefer the kit `Button`.
- Fonts come from Google Fonts; both nginx CSPs must allow them or the Docker build falls back to Arial.
- `.panel-detail` padding steps down per breakpoint; check 1024 in particular.
- New route: `App.tsx` **and** `e2e/routes.ts`. Changed a label an e2e test clicks (`e2e/<feature>.spec.ts`)?
  Update that test in the same change.
- Settings: one screen per section at `/profile/:section`; a new setting goes in `features/settings/registry.ts`
  and `defaults.ts`.
- **A percentage-sized child can't give its row a height.** `width: 100%` + `aspect-ratio` inside a flex or grid row
  left the row too short, so it overlapped what came under it. Size such items in container units (`cqi`) from an
  ancestor whose width is already known, and never put `container-type` on the row itself (that collapsed it further).
- **Empty slots still add gaps.** An empty `.page-header-right` added the header's gap once it stacked on phones;
  hide empty slots with `:empty { display: none }`.
- **A label hidden at small widths still needs a name.** If a breakpoint hides a button's text, give it an
  `aria-label` fallback or axe fails it (the tray `FilterMenu` at ≤480 px).
- **Vite can catch a half-written file** and serve an empty module (blank page, "does not provide an export named
  'default'"). Touch the file and reload instead of debugging the code.
- **E2e mocks follow the API types.** When the frontend starts reading a field (sleep `bedtime`), mocks without it
  crash the page in tests only; update the mocks in `e2e/*.spec.ts` in the same change.
- **Slow first loads make e2e flaky under parallel workers.** The first visit to a heavy page can pass 5 s; give that
  first wait `{ timeout: 15_000 }`. A test that fails in the full run but passes alone (`--workers=1`) is this.
- **Two sessions in one checkout:** agree upfront who commits which files; a hunk where one session's change sits on
  another's belongs to the session that owns the change underneath.

## 5. Done
1. The user saw it at phone, tablet and desktop (and dark) and approved it.
2. Nothing outside the request changed shape; out-of-scope ideas are proposed, not built.
3. **Only when the user asks:** run the gate once at the very end, `node scripts/verify.mjs --e2e`, fix what it
   reports, commit with the issue number. Never e2e or verify after every step or feedback round; never
   `npm run e2e` against 5080. The full e2e run takes 6+ minutes locally and CI runs it on every push: while
   working, run single specs (`npm run e2e -- -g "<describe>" --project=desktop`), and skip the local gate when
   the user says so.
