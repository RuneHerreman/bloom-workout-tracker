---
name: bloom-ui
description: Build or change frontend UI in Bloom (pages, components, popups, settings, CSS, texts) live in the built-in browser, universal styling and the kit first, following RULES.md. Use before writing or changing anything in frontend/bloom/src. Tests and verify run only at the very end, when the user asks for them.
---

# Build UI in Bloom

Read `RULES.md` first: it is the design system. This file is how to work.

## 1. Before the first edit: put the app on the user's screen
- API and Vite of **this** checkout up, the app open in the built-in browser, signed in as the seeded dev user, the pane shown
  (`show_pane` "preview"). The user looks along; screenshots by script are an extra. Leave the server running.
- `preview_start {name: "bloom-frontend"}` (API on 5080, the user's Docker stack) or `"bloom-frontend-branch"` (5174, API on 5180,
  throwaway database). In a worktree, check that the port serves that worktree and not the main checkout.
- Only the seeded user's data may change (`DomainDbSeeder.cs`). Never print `.local.env` values.
- The branch changed the API? The one on 5080 lacks it until it's rebuilt: say so.

## 2. The loop
1. **Find the level** (RULES §1): token, kit part, or page. Search who else uses it; a shared fix beats three local ones.
2. Change it, look at it in the pane, zoom into what changed, check sizes and overflow with `javascript_tool`.
3. Look at **every page the change reaches**, not only the one you started on.
4. Phone, tablet (768, 1024), desktop (1280–1440), 320 wide, dark. Filled, empty, loading, long text, error, every module off.
   **Hover what you touched**: a still picture hides a broken hover.
5. Go through the checklist, show the user, wait for their answer.

Type check (`npx tsc -p tsconfig.app.json --noEmit`) and `eslint` on the touched folders are fine while working.

## 3. Before you show it
`RULES.md` is the list. These are the ones that went wrong before:
- [ ] **Hover, press and focus** tried with a real mouse, light and dark.
- [ ] **320 wide:** no title wraps beside a control, no number is cut.
- [ ] **Loading:** slow the API down and look: real titles, one block per thing, nothing jumps.
- [ ] **Text:** read every new word again and take out what isn't missed.
- [ ] **Nothing extra:** go through `git diff`; whatever wasn't asked for goes out. Say what changed from the diff, not from memory.

## 4. Choices are the user's
- More than one sensible look (a new part, a popup, where a control lives)? Look at how good apps solve it, then show **pictures of the
  options on the real screens**, today's next to A, B and C, with your pick. Moving things between pages or changing a flow: ask too.
- **Before proposing a redesign**, open the page and its settings: is it still wrong, and can the user already change it themselves?
  (What the dashboard shows is a setting.) An old audit note is not proof.
- Read the answer literally. "Keep as is" means untouched. Add nothing they didn't ask for, no hover, no extra state; propose it instead.
- Don't propose live workout sessions (ticking off sets, rest timers).
- `docs/ui-audit/tools/` draws options on real pages without touching the source.

## 5. Gotchas
- Vite sometimes serves a half-written file ("does not provide an export named …"): `touch` it and reload.
- Fixed popovers live in `document.body`: they don't inherit custom properties from the tile. A parent with `container-type` or
  `overflow: hidden` clips anything not portalled.
- A percentage-sized child can't give its row a height: use container units (`cqi`) from an ancestor of known width, and never put
  `container-type` on the row itself.
- Empty slots still add gaps: `:empty { display: none }`.
- A label hidden at small widths still needs a name (`aria-label`), or axe fails it.
- Fonts come from Google Fonts; both nginx CSPs must allow them.
- New route: `App.tsx` **and** `e2e/routes.ts`. New setting: `features/settings/registry.ts` and `defaults.ts`.
- Moved, renamed or removed a text? `grep` it in `e2e/` and update that spec, and its mocks, in the same change. Text behind a "?" is only
  there after a click.
- Don't edit `src/` or open many pages while the e2e suite runs: Vite reloads and slow first loads make tests fail that are fine.
- Two sessions in one checkout: agree who commits which files.

## 6. Done
1. The user saw it at phone, tablet, desktop and dark, and approved it.
2. **Only when they ask:** `node scripts/verify.mjs --e2e` once, fix what it reports, commit. Not after every round, and never
   `npm run e2e` against 5080. While working, run single specs (`npm run e2e -- -g "<describe>" --project=desktop`).
