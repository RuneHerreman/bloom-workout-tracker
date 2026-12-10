---
name: bloom-ui
description: Design and build frontend UI in Bloom (components, popups, tiles, settings screens, CSS) live in the built-in browser, so it fits the existing look and works on phone, tablet and desktop. Use before writing or changing anything in frontend/bloom/src. Tests and verify run only at the very end, when the user asks for them.
---

# Build UI in Bloom

The rules in `AGENTS.md` ("Frontend UI/UX rules") still apply; this is how to get a change right without rounds
of "that looks off". The usual failures: something small built big, a popup in the wrong place, a heavier style
than the rest of the app, and "done" said before anyone looked at it on a real screen.

## 1. Work live in the built-in browser
UI work means: open the site in the built-in browser (the Claude app's browser pane), look at it, change the code,
look again, and repeat until it is right. Not offline screenshot scripts, not designer/reviewer subagent loops, not
test runs between steps.

- Start the dev server with `preview_start {name: "bloom-frontend"}` (`.claude/launch.json`: Vite on 5173,
  `.env.development.local` points it at the API on 5080). Vite hot-reloads, so every save shows up in the pane.
  **Leave it running** unless the user says to stop it.
- 5080 is the user's own Docker stack with their real data. While checking there, hover, open and press Escape;
  never save, rate, delete or submit.
- Does the branch add or change API endpoints? The 5080 image is older and answers 404. Use this branch's API instead:
  `npm run e2e:db`, then `preview_start` `bloom-api-e2e` (5180) and `bloom-frontend-e2e` (5174). Log in as the
  seeded user from `DomainDbSeeder.cs`. That database is throwaway, so saving there is fine.
- The loop, per change:
  1. edit the code;
  2. look at the changed screen in the pane (`computer {action: "screenshot"}`, `zoom` into the component you
     changed: a whole-page screenshot hides misalignment);
  3. check what a screenshot can't show with `read_page`, `read_console_messages` and `javascript_tool`
     (computed styles, element sizes, overflow);
  4. not right yet? Back to 1. Match the user's reference screenshots closely, not "a bit more similar".
- Check every size with `resize_window`: **phone** (`preset: "mobile"`, 375), **tablet** (`preset: "tablet"`,
  then 1024×768 too) and **desktop** (1440×900; the pane scales it down to fit, so zoom in to judge details).
  Then **dark mode** (`colorScheme: "dark"`, or `.dark` on the root). Reset with `preset: "desktop"` when done.
- Exercise every state: empty, filled, hovered, focused, open, long text, and the "everything off" user.
- When it looks right, send the user a screenshot (`SendUserFile` or the pane) and **wait for their OK**. Their
  feedback starts the next round of the same loop.
- Type check (`npm run build`) and lint are fine while working. They prove it compiles, not that it looks right.

## 2. Size a feature by its weight
- A small or optional thing (a rating, a toggle, a one-line note) lives inline or as a tile in an existing panel
  (e.g. the summary stats in `LogSummary`), never as its own section or card.
- Reuse visuals that already exist instead of inventing new ones: the editor should look like the saved state
  (the session-effort picker is the signal-bar meter, grown).
- One emphasis per screen. No new colours, shadows, radii or font sizes: use the tokens in `shared.css`
  (`--text-*`, `--radius-*`, `--shadow-sm`, `--shadow-widget`, `--ink`, `--ink-muted`, `--accent`, `--primary-*`).

## 3. Popups and overlays
- **Phone (`below("md")`, ≤768px):** a bottom sheet with `components/general/OverlayComponent.tsx`, thumb-sized
  controls (≥2.75rem), primary action on the right, buttons of equal height.
- **Wider:** a popover (see `features/logbook/components/SessionEffortStat.tsx`, `EffortPopover`):
  - anchored to the **whole** element it belongs to, so it never covers that element's own label or caption;
  - starts at the anchor's left edge, or ends at its right edge when the anchor is narrower than the popover
    (last column), so it stays inside its card; flips above when there is no room below;
  - a small caret pointing at the thing it edits;
  - `--shadow-sm` and a 1px `--border`, like every other raised surface. No custom heavy drop shadows;
  - `useFocusTrap`, Escape closes, a click outside closes, reposition on scroll/resize;
  - a short entrance animation at most, with a `prefers-reduced-motion` fallback.

## 4. Known gotchas
- `.button-component.grey` brings `width: 100%` and `margin-top: 0.75rem`. In a row of buttons override them
  (`flex: 1; width: auto; margin: 0`).
- Fonts load from Google Fonts. Both `frontend/nginx.conf` and `config/with-tailscale/nginx.conf` have a CSP
  that must allow `fonts.googleapis.com` / `fonts.gstatic.com`, or the Docker build falls back to Arial and
  vertical alignment (date inputs, numbers) shifts. The Docker frontend on 8000 only picks up changes after a rebuild.
- Grids inside cards (e.g. `.log-summary-stats`) respond to their container (`container-type: inline-size` +
  `@container`), not the viewport: the same card is narrow on desktop next to a sidebar and wide on a tablet.
- `.panel-detail` padding steps down per breakpoint; check 1024 in particular.
- Fixed popovers are portaled to `document.body`, so they don't inherit custom properties set on the tile;
  set them on the popover too (see `--rpe-warm`).

## 5. Structure
- Settings are one screen per section at `/profile/:section` (`ProfilePage.tsx`, `SECTIONS`). A new setting goes in
  `features/settings/registry.ts` and `defaults.ts`; a link to a setting points at its own screen
  (e.g. `/profile/features`), not `/profile`.
- New route: `App.tsx` **and** `e2e/routes.ts`. Replacing a component an e2e interaction test clicks
  (`e2e/<feature>.spec.ts`; shared helpers in `e2e/helpers.ts`)? Update that test in the same change.
- Components live in their feature folder (`features/<feature>/components`); shared ones in `components/general`.

## 6. Done
1. The user has seen the change live / in a screenshot at phone, tablet and desktop (and dark mode) and approved it.
2. Nothing outside what was asked changed shape.
3. **Only then, and only when the user asks for it:** run the gate once, at the very end:
   `node scripts/verify.mjs --e2e` (the layout/a11y suite, see `responsive-ui-check`), fix what it reports, commit.
   Never run e2e or verify after each step or each feedback round; on a multi-step task they run once, after the
   last step. Never run `npm run e2e` against 5080 (e2e has its own API on 5180 and database on 5433).
