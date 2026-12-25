# Bloom UI rules

The design system in one page. `SKILL.md` says how to work; this says what the result must look like. The
`ui-reviewer` agent checks diffs against it. `AGENTS.md` ("Frontend UI/UX rules") adds the tested basics:
breakpoints, touch targets, contrast and accessibility.

The feel: **tight, calm, quiet**. Little text, space instead of lines, one green action per view. When in doubt,
take something away.

## 1. Kit first
- Every element that shows up more than once is a component in `src/components/ui/`, with an entry in the
  `/dev/ui` gallery (`features/dev/UiGalleryPage.tsx`). Need a new look? Add a variant or prop to the kit
  component, not a class in the feature.
- Feature CSS (`features/<feature>/<feature>.css`) does **layout only**: grid, gap, order, widths. It doesn't
  style buttons, inputs, menus, chips or tiles.
- Which component for what:

  | Need | Use |
  |---|---|
  | Any button | `Button` (`primary`, `secondary`, `ghost`, `soft`, `danger`, `danger-ghost`, `link`; `sm`; `iconOnly` + `label`) |
  | Text, number, password, long text | `Field` + `Input` / `PasswordInput` / `Textarea`, `FieldGrid` for rows of fields |
  | A choice from a list | `Select` (styled native); 2–5 options side by side: `Segmented`; filters: `Chip` |
  | One tap adds a suggestion (a food to the plate) | `AddChip` (plus, name, muted detail, one line) |
  | A setting | `SettingRow` with `Switch`, `Select` or a `Button` as its control |
  | Any popup | `Sheet` (popover on desktop, bottom sheet ≤768, portalled to `body`) |
  | Actions under ⋯ | `Menu`; filters above a list: `Toolbar` + `SearchField` + `FilterMenu` (`iconOnly` in narrow sidebars) |
  | Numbers in a card | `StatGrid` / `MetricTile`; rows of cards: `TileGrid` |
  | A list of records | `ListCard`; real tabular data: `DataTable` (TanStack) |
  | Put things in order | `ReorderList` (drag the grip, arrow keys) |
  | Nothing to show yet | `EmptyState` (icon, one line, one action) |
  | A hint | `Tooltip` (a few words), `InfoHint` (an explanation behind ⓘ) |
  | Page and card titles | `PageHeader`, `CardHeader`, `SectionHeader` + `MoreLink` |

## Page frame, corners, selected
- **Every page body is `.page-body`** (`+ .reading` for one column, `+ .sections` for titled sections). It sets the side
  padding (`--page-pad`, so content starts under the page title), the gap under the header (`--page-top`), between cards
  (`--grid-gap`) and between sections (`--section-gap`). A page never sets its own padding, width or outer gap.
- **Corners go by role**: `--radius-lg` a surface, `--radius-md` what sits in it, `--radius-control` what you press (round),
  `--radius-mark` a small boxed letter (W, A1: a squircle, never a circle),
  `--radius-pop` menus, `--radius-round` bars and avatars, `--radius-sm|extra-sm` tiny marks. Never a literal radius.
- **Selected is flat, never a shadow**: one of several in a tray is white on the tray (`--selected`); something on by itself
  (a filter chip, the page you're on) gets the green tint (`--on-bg`, `--on-ink`).
- **Never `px`**: every size is `rem`, media queries too (`@media (max-width: 48rem)`), tested in `noPx.test.ts`. An icon's `size={16}` is sixteenths of a rem.
- **Where you are is square, what you press is round**: `.nav-item` (sidebar, More sheet, profile sections, a doc's contents) is the one style for navigation.
- **A time or a length is picked, not typed in a bare number box**: `TimePicker` (a time of day), `LengthPicker` (how long), next to `DatePicker`.
- **A page styles its layout, the kit styles the parts**: buttons are `Button`, labels and fields `Field` + `Input`, a white box `.ui-card`, a quiet box `.ui-panel`,
  headings `.ui-section-title` / `.ui-card-title` / `.ui-stat-group-label`, a small grey line `.ui-field-hint` (`.error` when it went wrong), nothing here yet `EmptyState`.
- **Weights are 400, 500, 600, 700**; padding, margin and gap are steps of 0.125rem.
- **A count is a number**: `4/3`, `2/8 weeks`, never "4 days this week, 1 over your goal". Dots or a bar still get their fraction next to the title.
- **No subtitle that restates the title, no sentence under a control its label explains.** How a number was worked out and how far to trust it goes behind a "?" (`CardHeader info`, `MethodHint`), not in a line under the card. A setting that depends on another uses `needs` in the registry.
- **Text that stays**: errors, warnings before something is lost, and why a number is missing.
- **A tray of choices has one height**: `--tray` (a button's; a field's inside a `Field`) or `--tray-sm`. What's in it is never
  taller than it is wide.
- A kit component imports its own stylesheet, so it never depends on which page was opened before.

## 2. Buttons
- **Every button is a pill** (`--btn-radius: 999px`); icon-only buttons are circles. No square buttons, anywhere.
- **One primary (green) per view.** In a page header that's the main action ("Log workout"); everything else in
  the header is `soft` (tinted pill, no border) or the ⋯ `Menu`.
- In dialogs, sheets and cards the actions sit **on the right, as wide as their text**: never stretched
  full-width, never side by side at 50/50. Order from left to right: quiet → primary, so the primary is under the
  thumb. A destructive action goes on the far left.
- Touch: 44 px high on `pointer: coarse` (2.75rem); 24 px hit box minimum everywhere.

## 3. No lines
- **No hairlines** between rows, list items, sections, table rows, card headers and footers. Separate with
  space (`gap`), grouping, and tinted surfaces (`--surface-less-light` rows, stat tiles, hover rows).
- Allowed: the borders of inputs and cards, the sidebar/tab-bar edges, the page header's bottom edge, and the
  logbook's notebook-style set rows (they are the look of that screen), and the line under each month heading in the
  logbook sidebar (the only divider in a list).
- No `border-top` "to make it look finished". If two blocks run together, add space.

## 4. Type and text
- Only the scale in `shared.css`: `--text-2xs` 11 · `xs` 12 · `sm` 13 · `base` 14 · `md` 16 · `lg` 18 ·
  `xl` 22 · `2xl` 28 · `3xl` 40. One font everywhere: the sans. No serif.
- Labels sit **4 px above** their input (`.ui-field { gap: 0.25rem }`); fields in a grid are `1rem` apart vertically.
- Focus on inputs is the border colour, not a glow.
- **Helper text only where the control isn't clear on its own.** Otherwise leave it out, or put it behind an ⓘ
  `InfoHint`. No marketing copy, no "Here you can…", no restating the label. A hint is one line.
- Empty states: one short sentence and the action. Placeholders show an example, not an instruction.
- Muted text uses `--ink-muted`, never `opacity`.

## 5. Popups and menus
- Every dropdown, menu, picker and popover is a `Sheet` (or `Menu` / `FilterMenu`, which use it): anchored
  popover above 768 px, bottom sheet below, portalled to `document.body` so no card clips it, Escape and an
  outside click close it, focus is trapped.
- Menu rows are `ui-menu-item` (icon, label, check for the picked one). Lists inside a menu have no lines.
- Native `<select>` only through `Select`.
- Generous, never cramped: menu section titles line up with the items' padding, tooltips get real padding
  (`.ui-tip`), popups breathe. Compact tooltips, tight tiles and too-padded menus are the most common complaint.
- Tooltips are portalled and fixed-positioned (`Tooltip`), so a sidebar or a neighbouring button never covers them.
- A popup never adds a browser history entry. Back leaves the page; Escape, ✕ or an outside tap closes the popup.

## 6. Size by weight
- A small or optional thing (a rating, a toggle, a note) lives inline or as a tile in an existing card, never as
  its own section.
- Secondary actions (import, export, settings, "by hand" paths) go in the header ⋯ `Menu`, not as links scattered
  under the content.
- One emphasis per screen. No new colours, shadows, radii or font sizes: tokens only (`--text-*`, `--radius-*`,
  `--shadow-sm|widget|pop|card`, `--ink`, `--ink-muted`, `--primary-*`, `--surface-*`).

## 6b. Numbers and data
- Per-item numbers (each set's peak, each day's value) are stat tiles, not a list: a grid with
  `repeat(auto-fill, minmax(~6rem, 1fr))`, 3–4 per row in a popup. The same data uses the same tile wherever it
  appears.
- One number per fact: never show two different values for the same thing (two averages for one workout). Pick
  the source and drop the duplicate.
- Don't squeeze extra numbers next to a row's index or label; give them their own place or leave them out.
- While rows are selected, the active filters stay visible (a bulk bar must not hide the filter chips).

## 7. Layout
- Desktop-first, `max-width` queries only, breakpoints 480 · 640 · 768 · 1024 · 1300 · 1500.
- Grids inside cards use container queries, not the viewport (the same card is narrow on desktop next to a
  sidebar and wide on a tablet).
- Dashboard tiles: `TileGrid`; "wide" tiles are half a row at ≤1300 and a full row only at ≤1024.
- Nothing scrolls sideways at 320 px; wide content goes in an `overflow-x: auto` wrapper.
- Page headers are standardised (`PageHeader` / `HeaderComponent`): same height and alignment on every page. A page
  whose header looks different is a bug, not a style choice.
