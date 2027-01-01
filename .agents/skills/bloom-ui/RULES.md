# Bloom UI rules

What the result must look like. `SKILL.md` says how to work; `AGENTS.md` ("Frontend UI/UX rules") has the tested basics
(breakpoints, touch targets, contrast, languages). The feel: **tight, calm, quiet**. When in doubt, take something away.

## 1. Universal first, then the kit, then the page
Solve it at the highest level that fits, in this order:

1. **Token** (`shared.css`): a colour, size, corner, gap. One change there moves every page.
2. **Kit** (`src/components/ui/`): use the part; if it almost fits, give it a prop or variant; if it's wrong, fix it for
   everyone; if it's missing and will show up twice, add it, with an entry in `/dev/ui`.
3. **Page** (`features/<feature>/<feature>.css`): layout only (grid, gap, order, widths). Never how a button, field, card,
   chip, heading or number looks.

- About to write a colour, a size, a corner or a shadow in feature CSS? Go one level up.
- Fixing a look on one page? Search for the same thing on the others and fix it in the shared place.
- Moving something to the kit deletes the old class. No two ways to do one thing.

## 2. Tokens
- **Only `rem`, never `px`**, in padding, gaps, sizes, borders and media queries (`@media (max-width: 48rem)`; `noPx.test.ts`).
  An icon's `size={16}` is sixteenths of a rem. Padding, margin and gap are steps of 0.125rem.
- **Text sizes**: `--text-2xs` 11 · `xs` 12 · `sm` 13 · `base` 14 · `md` 16 · `lg` 18 · `xl` 22 · `2xl` 28 · `3xl` 40.
  Weights 400, 500, 600, 700. One font.
- **Text centres itself**: `fonts.css` corrects Archivo's metrics, so `align-items: center` puts capitals in the middle. Kit labels also trim to their capitals (`text-box`), which keeps them centred at Windows' 125% scaling; any other text in a button goes in `<span className="ui-label">` **(tested: `label.test.ts`)**. Check centring at 125% too, not only 100% and 200%.
  Never nudge a label with padding, a margin or a transform. One-line labels in a control use `line-height: 1`.
- **Headings step down**: page `xl` > section `lg` > card and tile `md`. A heading is never as big as the one above it.
- **Corners by role**: `--radius-lg` a surface · `md` what sits in it · `control` what you press (round) · `mark` a boxed letter
  (squircle) · `pop` menus · `round` bars and avatars · `sm`, `extra-sm` tiny marks.
- **Page frame**: every page body is `.page-body` (`.reading` one column, `.sections` titled sections). It sets padding, the gap
  under the header, between cards and between sections; a page never sets its own.
- Muted text is `--ink-muted`, never `opacity`. No new colours, shadows, corners or font sizes without a token.

## 3. Flat
- **Cards have one very faint shadow** (`--shadow-card`) and no arrow that says "you can press this". No hover look either: the
  cursor is enough. Bigger shadows are only for what floats: menus, popovers, the search bar over a list.
- **Selected is flat**: one of several in a tray is white on the tray (`--selected`); something on by itself gets the green tint
  (`--on-bg`, `--on-ink`).
- **No hairlines** between rows, sections, table rows, card headers and footers. Use space and tint. Allowed: borders of inputs, the
  sidebar and tab bar edge, the page header's bottom edge, the logbook's set rows and its month headings.
- **Where you are is square, what you press is round**: `.nav-item` for navigation, pills for buttons, circles for icon-only.

## 4. Text and clutter
Every word has to earn its place. Before adding one, ask what breaks without it.
- No subtitle that restates the title, no sentence under a control its label explains, no "Here you can…".
- **A count is a number**: `4/3`, `2/8 weeks`, not "4 days this week, 1 over your goal". Don't repeat what's beside it (a year, a unit).
- How a number was worked out, and how far to trust it, goes behind a "?" (`CardHeader info`, `MethodHint`, `InfoHint`).
- Empty states: one short sentence and one action. Placeholders show an example, not an instruction.
- **Keep**: errors, warnings before something is lost, and why a number is missing.
- One emphasis per screen. A control nobody came for (a date stepper, a filter, a setting) is small and quiet, as wide as its
  content; never a filled bar across the card.

## 5. Which part

| Need | Use |
|---|---|
| Any button | `Button` (`primary`, `secondary`, `ghost`, `soft`, `danger`, `danger-ghost`, `link`; `sm`; `iconOnly` + `label`) |
| Text, number, password, long text | `Field` + `Input` / `PasswordInput` / `Textarea`; `FieldGrid` for rows of fields |
| A date, a time of day, a length | `DatePicker`, `TimePicker`, `LengthPicker`; never a bare number box. A date in a `SettingRow`: `DateButton` |
| A choice | list: `Select`; 2–5 side by side: `Segmented` (`tabs` when each shows another view, never a tray of your own); a few with longer words: `ChoiceList`; filters: `Chip`; one tap adds: `AddChip` |
| A setting | `SettingRow` with `Switch`, `Select` or `Button`; one that depends on another uses `needs` in the registry; several of a list: a row with a `FilterMenu setting` ("5 of 7"), never chips. Its page and heading: `settings/subjects.ts`, one card per page |
| Any popup, its foot | `Sheet`, `SheetActions` |
| Actions under ⋯, filters above a list | `Menu`; `Toolbar` + `SearchField` + `FilterMenu`; more than one filter in a narrow list: `FiltersMenu` (one button, a section each) |
| A white box, a quiet box | `Card` / `.ui-card`, `.ui-panel` |
| Titles | `PageHeader`, `SectionHeader` + `MoreLink`, `CardHeader` |
| Numbers in a card, tiles in a grid | `StatGrid`, `MetricTile` in `TileGrid` |
| How a number moved | `Change` |
| Stepping through weeks, months, years | in a graph: `PeriodNav` / `DayNav`; anywhere else: `PeriodSwitcher` in the page header |
| Records, real tables, things to order | `ListCard`, `DataTable`, `ReorderList` |
| What kind of training a row is | `KindIcon`, its left edge in line with the search field above |
| Nothing here *yet* | `EmptyState` with `ghost="rows"` or `"chart"`. Errors, "module off", "no matches": without `ghost` |
| Couldn't load | `LoadFailed`; never shown as empty |
| On its way | `LoadingCard`, `SkeletonRows`, `MetricTile loading`, `Graph loading` |
| A Recharts graph | `Graph` (`components/charts`): one height while it loads, is empty or changes. A skeleton the first time only; after that `useEasedChart` moves the old line to the new one |
| A hint | `Tooltip` (a few words), `InfoHint` (an explanation) |

A kit part imports its own stylesheet, so it never depends on which page was opened before.

## 6. Buttons
- **One primary (green) per view.** Everything else in a page header is `soft` or in the ⋯ `Menu`.
- **A popup ends in `SheetActions`**: one primary as wide as the popup. A second action (delete, back, add to plate) sits small on its
  left, never 50/50, never stacked. No Cancel: the × closes.
  In a form it's pinned to the bottom, so a long form never cuts it off. Adding and editing a thing is one dialog (`Overlay` with `form-dialog`).
- In cards: on the right, as wide as their text, quiet → primary; a destructive action far left.
- 2.75rem high on touch; 1.5rem hit box at least, everywhere.

## 7. Fields
- The outline of a field stays as it is. The label sits 0.5rem above it; fields are 1rem apart. Focus is the border colour, no glow.
- Fields and trays side by side have one height (`--field-height`, `--tray`, `--tray-sm`).

## 8. Popups
- `Sheet`: a popover on its anchor's left edge (the right edge when it doesn't fit or would leave its card, `popoverLeft`) above 48rem, a bottom sheet below, portalled to `body`, Escape and an outside click close it.
- On a phone it runs edge to edge, rounded on top. Its bar drags up to full screen and down to close (`useSheetDrag`); a sheet that is
  always full screen has no bar. Always a title, and × on the right.
- A dialog with its own width sets `--panel-width`, never `width`.
- **Even all round**: what sits in a corner of a popup is as far from the top or the bottom as from the side.
- They breathe: menu titles line up with the items, tooltips keep their padding (`.ui-tip`), nothing cramped.
- A popup never adds a history entry: Back leaves the page.

## 9. Numbers
- **Big numbers are black** (`--ink`, 600), their unit small and grey. Colour is for the change beside them: `Change`, green up, orange down.
- One number per fact: never two values for the same thing. The same data uses the same tile wherever it appears.
- Per-item numbers (each set's peak, each day's value) are tiles in a grid, three or four across in a popup, not a list.
- While rows are selected, the active filters stay visible.

## 10. Loading
- **What we already know is there**: titles, labels, periods, search. Only what's on its way is grey.
- **One block per thing**: the body of a card, a whole row, a whole tile. Never one per word, number or icon.
- As high as what replaces it, so nothing jumps.

## 11. Layout
- Desktop-first, `max-width` queries, only the breakpoints in `breakpoints.ts`. Grids inside cards use container queries.
- A small or optional thing lives inline or as a tile in an existing card, never as its own section. Secondary actions go in the ⋯ `Menu`.
- Nothing scrolls sideways at 320; wide content goes in an `overflow-x: auto` wrapper.
- Too many options for a tray: keep their padding and let it scroll (`.tray-scroll` inside the tray, with `useScrollFade`). Its content is masked at the edge; never lay a gradient over it.
- A page whose header looks different is a bug, not a style choice.
