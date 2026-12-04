---
name: responsive-ui-check
description: Verify that a Bloom frontend change lays out correctly on phone, tablet and desktop and meets the accessibility rules, using the Playwright layout suite, then fix what it reports. Use after any change to pages, components or CSS, or when a layout bug is reported on a device.
---

# Responsive UI check

## Run
```sh
cd frontend/bloom
npm run e2e:db            # once per session: Postgres for the API (Docker)
npm run e2e               # API (dev seed data) + Vite on :5174, every page × 8 viewports
npm run e2e:report        # screenshots per page and viewport, traces for failures
```
Quicker loops: `npm run e2e -- --project=phone --grep "/insights"`.
New page? Add it to `e2e/routes.ts` first.

Viewports (one per breakpoint band): 320, 390, 600, 768, 1024 (touch), 1280, 1440, 1920.

## Read failures
Each failure names the page, viewport, rule and element (`tag#id.class > … "text"`):

| Rule | Usual cause | Fix |
|---|---|---|
| `page-scrolls-sideways` / `element-off-screen` | fixed widths, `100vw`, long unbroken text, wide table | `max-width: 100%`, `min-width: 0` on flex/grid children, `overflow-wrap: anywhere`, wrap tables in `overflow-x: auto` |
| `text-clipped` | `overflow: hidden` on a box too small for its text | let it wrap, or add `text-overflow: ellipsis` + `white-space: nowrap` and a `title` |
| `tap-target-too-small` | small text links / icon buttons on touch | add the selector to the TOUCH TARGETS block at the end of `components.css` |
| `axe:color-contrast` | muted/faded text | use `--ink-muted` or darker; no `opacity` on text; check `.dark` too |
| `axe:scrollable-region-focusable` | scroll container with no focusable content | `tabIndex={0} role="region" aria-label="…"` |
| `axe:target-size` | targets < 24px or overlapping hit boxes | real min-height, not negative margins that overlap neighbours |

## Fix rules
- Use only the breakpoints in `src/utils/breakpoints.ts`; desktop-first `max-width` queries.
- Fix the component's CSS, not the test. If a check is genuinely wrong, fix the checker in `e2e/layout.ts`
  and prove it still catches real breakage.
- Look at the report screenshots for phone, tablet and desktop before calling it done: the suite catches
  breakage, not ugliness.
