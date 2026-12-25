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

## 3. Checklist
- [ ] **Level:** no colour, size, corner or shadow in feature CSS; nothing in the kit done twice; old classes deleted.
- [ ] **`rem` only**, tokens only, headings one step apart.
- [ ] **Flat:** only the faint `--shadow-card`, no hover look on cards, no hairlines, selected without shadow.
- [ ] **Text:** every line earns its place; counts are numbers; explanations behind "?".
- [ ] **Weight:** one green primary, one emphasis; side controls small, quiet, as wide as their content.
- [ ] **Loading:** real titles, one block per thing, same height as the result.
- [ ] **Sizes:** all widths and dark looked at; no sideways scroll; cut text ends in an ellipsis.

## 4. Choices are the user's
- More than one sensible look (a new part, a popup, where a control lives)? Look at how good apps solve it, then show **pictures of the
  options on the real screens**, today's next to A, B and C, with your pick. Moving things between pages or changing a flow: ask too.
- Read the answer literally. "Keep as is" means untouched. Change nothing they didn't ask for; propose it instead.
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
- Changed a label an e2e test clicks, or a field the frontend reads? Update that spec and its mocks in the same change.
- A test that fails in the full run but passes with `--workers=1` is a slow first load: give that wait `{ timeout: 15_000 }`.
- Two sessions in one checkout: agree who commits which files.

## 6. Done
1. The user saw it at phone, tablet, desktop and dark, and approved it.
2. **Only when they ask:** `node scripts/verify.mjs --e2e` once, fix what it reports, commit. Not after every round, and never
   `npm run e2e` against 5080. While working, run single specs (`npm run e2e -- -g "<describe>" --project=desktop`).
