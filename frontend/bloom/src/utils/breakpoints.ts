/**
 * The breakpoint scale, in 1/16 rem. Every `@media (max-width: …rem)` uses one of these
 * values (breakpoints.test.ts fails otherwise), and the Playwright layout suite (e2e/) checks
 * every page at a viewport inside each band.
 *
 * Desktop-first: base styles target wide screens; each `max-width` query narrows them.
 *
 *   ≤ 480   xs   small phones          (one column, tightest spacing)
 *   ≤ 640   sm   phones                (stacked forms, full-width cards)
 *   ≤ 768   md   phone → tablet edge   (sidebar becomes bottom nav, thumb-sized controls)
 *   ≤ 1024  lg   tablets / small laptops (two columns become one where they would squeeze)
 *   ≤ 1300  xl   laptops               (dense grids drop a column)
 *   ≤ 1500  2xl  large desktop tweaks (marketing page only)
 *
 * CSS can't read custom properties inside media queries, so the numbers are written out in CSS.
 */
export const BREAKPOINTS = {
    xs: 480,
    sm: 640,
    md: 768,
    lg: 1024,
    xl: 1300,
    "2xl": 1500,
} as const;

export type Breakpoint = keyof typeof BREAKPOINTS;

/** `matchMedia` query for "at or below" a breakpoint, matching the CSS convention. */
export const below = (bp: Breakpoint) => `(max-width: ${BREAKPOINTS[bp] / 16}rem)`;
