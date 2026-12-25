# Kit audit: one style everywhere

25 December 2026. Covers every screen of the signed-in app: 39 pages at phone, tablet and desktop, light and dark,
plus about 100 popups, sheets, menus and edit states on phone and desktop. Loading, error and new-account states were checked on
12 pages, on a phone. The landing page is out of scope. The tables describe the app before batch 1.

The four older reports in this folder look at what each area should *do*. This one looks at whether it is *one app*.
Where they overlap, the older number is given.

**Not covered:** the app with every module switched off, a real phone (all phone shots are an emulated 390 px screen), and
screen-reader use. "Set goal" and the workout's Effort popup were not opened. Compare was only seen empty.

## The short version

The kit is good. What you notice as "still inconsistent" has five causes:

1. **Controls are rebuilt by hand.** 204 plain `<button>` in 82 files and 67 plain `<input>` in 39 files, next to the kit's.
   Measured on screen: 47 different button looks on phones, 48 on desktop.
2. **Three chart systems and several one-offs.** The kit chart draws its own SVG (8 uses), five files use recharts, each with its own
   tooltip, and the activity page has a third. Line weight, greens, axes, legends and range buttons all differ.
3. **Food is its own design system**: its own buttons, tabs, inputs, focus colour, card corners and button order.
4. **Some field types are missing from the kit**, so pages fall back to what the browser draws: time, duration, number with a unit.
   That is where the logbook minutes field comes from.
5. **There are tokens, but no spacing scale.** Over 50 spacing values, about 30 ways of writing a corner radius, 8 font weights, 16 icon sizes.

## Batch 1: picked and built (commit f42de7f1)

| Choice | Picked | Built |
|---|---|---|
| Fields | **Today's box stays**: same outline, colour, corners and height, normal time fields. No "h / min" fields. | Kit chevron in every select and date field; short fields two in a row on phones, long ones (email, password) alone; ⓘ sits next to its word |
| Workout header | A | Date, start time and length as three pills under the title; the title wraps instead of being cut |
| Charts | A, calmer | Smooth line that never overshoots, rounder axis steps, times as 22:45, volume in tonnes; PR chart is one line with orange PR dots; the "a clear change" chip is gone; "How do we know?" is a ? icon |
| Selected | A | One raised pill in a tray for every tab, range, chip and choice |

Also fixed: K1, K2, K3, K4 (one "Couldn't load … Try again"), K5, K9, K15, K16. **K7, K8 and the new field types in "New or changed in the kit" are dropped**
by the user's choice. The first session in a period no longer counts as a new PR. Pictures: `built-1/`.

Still open here: the recharts files keep their own engine (now with the same curve, colours and dots); GoalChart keeps its own legend;
UnsavedChangesDialog uses the old buttons.

## The list

**Status on 25 December 2026** (the table texts below describe the app *before* any fix; the user's picks win over the "Fix" column):

- **Fixed:** K1–K6, K9, K15, K16, K18, K25, K34 (old button component deleted).
- **Fixed another way:** K7, by `TimePicker` and `LengthPicker` instead of the fields named there.
- **Dropped by the user:** K8. Never change the field outline.
- **Partly:** K17 (same curve and colours, still recharts; GoalChart has its own legend), K23 (gear done; other empty charts show faint bars but keep the frame and "–"),
  K29 (one row at 390 px; the workout page and Food keep their own header), K31 (× on the right, except the full-screen Food dialogs), K32 (`SheetActions` in popups; the Food wizard still has its own footer),
  K42 (four weights), K43 (0.125rem grid).
- **Open, waits for a choice in the next batches:** K27, K28, K33, K36, K38.
- **Not touched:** K14 (sign-in pages were left alone).
- **Not rechecked since the audit; look on screen before fixing:** K10–K13, K19–K22, K24, K26, K30, K35, K37, K39–K41, K44, K45.

Severity: **4** broken, **3** hurts often, **2** looks wrong, **1** detail. Sorted by what to fix first.

### Broken

| # | Sev | Where | What's wrong | Fix |
|---|---|---|---|---|
| K1 | **4** | Profile → Delete account | The dialog has no styles at all: its classes exist in no stylesheet. The text lands loose at the bottom of the page; on a phone it is off screen. | Kit `Sheet` with a danger variant (`ConfirmSheet`), used by every "are you sure" |
| K2 | **4** | Logbook, when loading fails | Says "No logs yet — start your first workout." A server error looks like all your workouts are gone. | One kit `LoadError` (icon, sentence, Try again). Empty is only shown when the answer *was* empty |
| K3 | **3** | Templates, Insights, Dashboard, when loading fails | Grey loading shapes stay forever (still there after 15 s) and nothing says it failed, or only a banner does. | Same `LoadError`, in the card that failed |
| K4 | **3** | Every page's error | Seven looks: bar with rounded corners (Dashboard), bar touching the screen edges (Inbox), the bare word "Error" (Food), red line (Programs), grey line (Weight), icon with Try again (Leaderboard, Weekly review), nothing (1RM). | Same `LoadError`. Weekly review already has the right one |
| K5 | **3** | Phone and tablet, new meal and new recipe | No title in the header. On phones the cards run to the screen edge and Save touches it. | Kit `PageHeader` with title, normal page padding |

### Fields

| # | Sev | Where | What's wrong | Fix |
|---|---|---|---|---|
| K6 | **3** | Logbook, minutes field | An invisible 72 px box, text pushed right, a dash and a loose "min". On phones it falls on its own line. Nothing shows you can type there. The title is cut off without "…" | New kit `DurationField` and `TimeField`, new header. **Choice 2** |
| K7 | **3** | Cardio fuel, add a race, add food, log time | Durations use the browser's *clock time* field: "01:30" means 1 h 30 here and half past one there. Browser icon, different on every device. | `DurationField` ("1 h 30 min") and `TimeField` ("18:10"), drawn by the kit |
| K8 | **2** | All inputs and selects | The outline is 1.8:1 on white and 1.3:1 in dark mode; 3:1 is needed when the outline is the only sign that something is a field. | **Choice 1** |
| K9 | **2** | All selects and date fields | The arrow is an inline drawing from another icon set, not Bloom's chevron. | The Material chevron in a fixed 20 px slot, 12 px from the edge |
| K10 | **2** | Text in fields on phones | Text in a field is 16 px (needed, or iPhones zoom in), next to labels and buttons of 13–14 px. It reads as "font too big". | Keep 16 px. Give fields one height (44 px), unit and icon slots, and put short ones side by side |
| K11 | **2** | 1RM, macro calculator, templates | Three −/+ or number fields: kit `Stepper`, `StepInput`, `DurationInput`. | One `NumberField` with optional unit and −/+ |
| K12 | **2** | Program editor, "Km" | Large empty square boxes beside quiet selects. | `NumberField` with "km" as unit, sized to its content |
| K13 | **2** | Dates | Different icon, format and width on phone and desktop. | One `DateField`: Bloom's text ("Thu 24 Dec") on both, the phone's own picker behind it |
| K14 | **2** | Login | The labels are placeholders, so they vanish as you type. Square button. | Kit `Field` + `Button` |
| K15 | **1** | Labels with ⓘ | A gap of about 15 px between the word and its ⓘ on touch screens. | The touch area grows outside the layout, not in it |

### Charts

| # | Sev | Where | What's wrong | Fix |
|---|---|---|---|---|
| K16 | **3** | Best efforts | The axis reads 23, 23, 23, 23, 24. | Axis labels for times: round to 5, 10, 15, 30, 60 s and print m:ss |
| K17 | **3** | 1RM calculator, macro plan, goals, key lifts | recharts versions with other line widths, a different green and range buttons (3m 6m 1y All against D W M 3M Y All). The 1RM curve dives and hooks at the end. | One chart component. **Choice 3** |
| K18 | **2** | Every line chart | Straight joins between points on a 1.5 px line: the jagged look. | A curve that can't overshoot, only where it's honest. See "Smoothing" |
| K19 | **2** | Weight trend | "Trend" and "Scale weight" have the same green square, though one is a line and one is dots. | The legend draws the mark itself: a line, a dot, a bar |
| K20 | **2** | Every kit chart | The first date sticks out to the left of the card's text. Up to a quarter of the height is empty. Sleep counts 2.5, 5, 7.5 hours. | First and last label align to the edges. Range follows the data. Steps people count in: 1, 2, 5, 10 (hours: 1, 2, 4) |
| K21 | **2** | Activity page | Axes read 3:10, 5:27, 7:45 and 121, 142, 162. Labels on the left here, on the right in Insights. Smaller card corners. | Same chart, same axis rules |
| K22 | **2** | Calories, macros | One 17,467 kcal day flattens all others. | Clip the bar with a break mark and print its value |
| K23 | **2** | Gear, training load, a new account | An empty chart still draws its frame, range buttons and "–". | One `ChartEmpty`: a sentence and the button that starts the data |
| K24 | **2** | recharts and activity axes | Axis text is 3.9:1; 4.5:1 is needed. | `--ink-muted`, as in the kit chart |

### Choosing, moving, reading

| # | Sev | Where | What's wrong | Fix |
|---|---|---|---|---|
| K25 | **3** | Everywhere you pick one of several | Seven looks for "selected": white tile in a tray, dark green pill, beige with dark border, light green block, black underline (Food), green-edged square (Export), grey capsule (food days). | One look, three sizes. **Choice 4** |
| K26 | **2** | Dark mode, trays | The selected tile is *darker* than its tray, so it looks pressed in; in light mode it is raised. | Selected is always the lighter surface |
| K27 | **2** | Period arrows | Three styles: both arrows on the left with the date in the middle (Insights), a pill in the header (week, year, leaderboard), day capsules (Food). | One `PeriodStepper`: ‹ 26 Sept – 25 Dec › as one object |
| K28 | **2** | Big numbers | Bold black in Insights, thin green in weekly review, year, 1RM and macros. | One `BigNumber`. Question 2 |
| K29 | **2** | Page headers on phones | Between 62 and 120 px high. Buttons drop below the title (Templates, Cardio fuel, Weekly review). Food writes "TODAY" in capitals. A workout has a small "‹ Logbook" link instead of a header. | `PageHeader`: one height, at most two actions, the rest in ••• |
| K30 | **2** | Best efforts | "Race predictions" and "Critical speed" have larger headings, sit outside a card and have a white table header. "1 rows". | `Section` + `Card` + one kit `Table` (12 plain tables today) |
| K31 | **2** | Popups | 23 use the old overlay, 14 the kit sheet. Close is a round button on the left (Food, add exercise) or an × on the right. | All on `Sheet`; × on the right; title always there |
| K32 | **2** | Food dialogs | Next above Cancel, the reverse of the rest. | `SheetActions`: same order everywhere |
| K33 | **2** | Food page | 8 px corners where cards have 16. Thick grey bars for "no target". Black focus edge. | Kit `Card`, `Meter`, `Field`. Question 3 |
| K34 | **2** | Buttons | "Log weight" is soft beige on the dashboard and green-outlined in Insights and Profile. Ten files still use the old button. Export and login buttons are square. | `Button` only; delete the old one |
| K35 | **2** | Menus | Text is cut: "Create template fro…", "Mark day as fully log…". | Menu grows to its text, up to the screen width, then wraps |
| K36 | **2** | Cards | Padding and corners differ on tool pages (22×24), Food (14×18, 8 px), Import (40×24, 8 px), Sleep (14×16), Inbox and Logbook (small corners). | `Card` without overrides |
| K37 | **2** | Weekly review | Text wraps tightly under the numbers on phones; a large empty column on desktop. | Kit stat tiles, two-column grid |
| K38 | **1** | Loading | "Loading…" as text (Programs), one big grey block (Inbox, Food), or shapes that match the content (Dashboard, Logbook). | Matching shapes everywhere |
| K39 | **1** | Connections, new account | "Remove" is offered for data that was never uploaded. | Show it only when there is something to remove |

### Icons, colour, type

| # | Sev | Where | What's wrong | Fix |
|---|---|---|---|---|
| K40 | **2** | Icons | One package (Material Symbols), good. The exceptions: gear icons are hand-drawn thin outlines, foods are emoji, "★" and "•••" are typed characters, the select arrow is from another set. | All from `components/icons` |
| K41 | **2** | Icon sizes | 16 sizes from 10 to 32 px. The same file is scaled to all of them, so the lines get thicker or thinner. | Three sizes: 16 (in text and buttons), 20 (on their own), 24 (navigation) |
| K42 | **2** | Text sizes and weights | On phones, text renders at 9.75, 10, 10.6, 11.4, 12.75 and 22.5 px, sizes nobody chose. Weights 400 to 800 in eight steps. | Only the eight size tokens. Three weights: 400, 500, 600 |
| K43 | **2** | Spacing | More than 50 values. | A 4 px scale: 4, 8, 12, 16, 20, 24, 32, with a test that refuses anything else |
| K44 | **2** | Colours | 74 colours typed into the CSS, 34 in components. Habit dots are blue and magenta. Two chart greens. | Tokens. Map and heart-rate zone colours get tokens of their own |
| K45 | **1** | Food tabs, sidebar and others | Seven labels in CAPITALS. | Sentence case |

## Smoothing: what it does to the truth

Tested on Bloom's own bench press data from the test account (24 readings). "Invented" is how far the line goes above or below the two
readings it connects.

| Curve | Furthest invented value | Stretches affected |
|---|---|---|
| Straight | none | 0 of 23 |
| **Monotone** | **none** | **0 of 23** |
| Catmull-Rom | 1.2 kg | 9 of 23 |
| Cardinal ("tension") | 1.9 kg | 10 of 23 |
| Natural | 2.9 kg | 13 of 23 |

So the answer to "should they have tension": **no tension, but a monotone curve**. It looks as soft and never draws a
weight you didn't lift ([d3](https://d3js.org/d3-shape/curve) describes the same property). It still suggests a *path* between points: with three
weeks between two sessions, a curve claims a gradual change nobody measured. And curving a line is not averaging it; a
moving average changes the numbers and has to be named ([EU dataviz guide](https://data.europa.eu/apps/data-visualisation-guide/smoothing-lines)).

| What is shown | Line | Points |
|---|---|---|
| Already averaged: weight trend, expenditure, fitness and fatigue, 7-day HRV | Monotone, 2.25 px | Raw readings as small open dots |
| A record or a target: PR so far, best effort, calorie target | Steps. It holds until it changes ([EU guide](https://data.europa.eu/apps/data-visualisation-guide/line-interpolations)) | A dot at each change |
| Separate sessions: heaviest set, pace per run | Thin, faint, straight | Clear dots: the sessions are the data |
| Measured every second: heart rate, pace, elevation in one activity | Straight. Dense enough to look smooth | None |
| Counted per day or week: sets, volume, steps, calories | Bars, always from zero ([Datawrapper](https://www.datawrapper.de/academy/why-our-column-and-bar-charts-start-at-zero)) | – |
| Fewer than 3 points | No line | Dots, and a sentence saying more is needed |

Missing days stay a gap when the gap means something (no sleep recorded), and are bridged when it doesn't (no weigh-in).

**Axes.** Lines may start above zero ([EU guide](https://data.europa.eu/apps/data-visualisation-guide/scales-in-line-charts), [Carbon](https://carbondesignsystem.com/data-visualization/axes-and-labels/)); bars may not.
Three to five labels, in [familiar steps](https://developer.apple.com/design/human-interface-guidelines/charts), never two labels that print the same.
**Legends.** Label the line itself where there is room, a legend where there isn't, none for a single series ([Carbon](https://carbondesignsystem.com/data-visualization/legends/), [Datawrapper](https://www.datawrapper.de/blog/text-in-data-visualizations)).
**One look.** Apple asks for [one visual approach to all charts in an app](https://developer.apple.com/design/human-interface-guidelines/charting-data), so what you learn on one works on the next.

## Other research behind the fixes

- **Fields.** The width should hint at the answer ([Baymard](https://baymard.com/blog/form-field-usability-matching-user-expectations)). The browser's number field
  changes values on scroll and misreads input; GOV.UK [moved away from it](https://technology.blog.gov.uk/2020/02/24/why-the-gov-uk-design-system-team-changed-the-input-type-for-numbers/) to a text field with a number keyboard. Units belong at the end of the field ([ONS](https://service-manual.ons.gov.uk/design-system/patterns/numeric-values)).
- **Outlines.** 3:1 is needed when the outline is the only sign of a field ([WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)).
- **Empty or broken.** An empty screen should say what the system's state is ([Nielsen Norman Group](https://www.nngroup.com/articles/empty-state-interface-design/)). "Nothing here" and "couldn't load" are different messages.
- **Icons.** Material Symbols has [optical sizes from 20 to 48](https://developers.google.com/fonts/docs/material_symbols) so lines stay equally thick. That is why three sizes beat sixteen.

Not found: a source that settles one "selected" look for tabs, trays and chips together. Choice 4 is taste, not research.

## New or changed in the kit

New: `DurationField`, `TimeField`, `NumberField` (replaces three), `LoadError`, `ChartEmpty`, `ConfirmSheet`, `PeriodStepper`, `BigNumber`, `Table`.
Changed: `Input` and `Select` (one shell with icon and unit slots), `Segmented`, chips and tabs (one look), `Legend` (draws the mark), `TimeChart` (curves, steps, axes), `Menu`, `PageHeader`.
Removed once unused: the old button, the old overlay, recharts (question 4), all `.food-*` controls, `StepInput`, `DurationInput`.
Guarded by tests, so it can't creep back: no plain button, input or select outside the kit; no size, weight, space or colour that isn't a token.

## Order

1. **First set of choices** (`kit-choices-1.html`): fields, the logbook header, charts, "selected".
2. Broken things K1–K5. No choice needed; they get the kit's sheet and error card.
3. Second set: page headers, big numbers and stat tiles, cards and section headings, lists and tables.
4. Third set: sheets and dialogs, menus, empty and loading states, period stepper.
5. Fourth set, whole screens: dashboard, workout, food day, weekly review, macro calculator, best efforts.

## Later: human touches

Not now, but worth keeping:

- The flower in the logo opens a petal for each training day of the week, and is in full bloom when you reach your goal.
- A new PR gets a small burst of petals once, on the set that earned it. Not when reduced motion is on.
- Empty screens with a seed, a sprout, a bud: how much data Bloom has to work with.
- A number compared to something real now and then: "7 tonnes. About one elephant."
- Year in review with a garden: one flower per workout, its colour by type, its size by effort.
- A kind line after a gap instead of a broken streak: "Welcome back. Last time you squatted 100 kg."

## Questions for you

1. **How full may a screen be?** Calm (more air, one thing per row), as now, or compact (more numbers at once).
2. **What colour are big numbers?** Black, with green, red and orange only when they mean something; or green as in weekly review.
3. **Food:** fully the same as the rest, or its own accent on shared parts?
4. **Charts:** one Bloom-made chart everywhere and recharts removed, or everything on recharts?


## Round: one language, one kit (2026-12-25)

- Selected is flat, no shadow. Cards 8px, buttons and chips round, letter marks squircle, phone sheets 16px on top.
- Navigation (`.nav-item`) is square with a bar on the left: sidebar, More sheet, profile sections, docs contents.
- Trays share one height (`--tray`), buttons' or fields'.
- New: `TimePicker`, `LengthPicker`, `.ui-panel`, `Field hideLabel`. Gone: `ButtonComponent`, `.tool-field`, ~125 unused classes.
- No `px` in any stylesheet, media queries included (`noPx.test.ts`). Four font weights; spacing on a 0.125rem grid.
- Not touched: landing page and sign-in pages (beyond px to rem). Tests, lint and build not run yet.

## Handover (25 December 2026): start here

Branch `claude/ui-audit-kit-57c573`, not pushed. Commits: `f42de7f1` (one kit everywhere), `16f3bd32` (less text).
Read `.agents/skills/bloom-ui/RULES.md` first.

### Batch 2: what the user picked (pictures in `kit-choices/`)

| # | Pick, in the user's words | State |
|---|---|---|
| 5 Headers | A: extras into the ⋯ menu, "but on desktop it shouldn't be, because there is space" | Built. Phone: Programs in the menu, no keyboard-shortcut icon. At 320 px Dashboard and Leaderboard still take two rows |
| 6 Lists | A (icons), "but the green/orange still needs to be there and look clean, make variations", "less left padding"; then A, soft tint (`6b-list-icons.png`) | Built: `KindIcon`, `--kind-*` tokens (light and dark), in the logbook, templates, exercise library and My exercises. The icon follows the exercise's `discipline`; cardio without one (cricket, rowing) gets the pulse |
| 7 Popups | A (one big button, × closes, no Cancel); on phones edge to edge; drag bar to full screen | Built: `SheetActions`, `hooks/useSheetDrag.ts`, `OverlayComponent`, `Sheet` (popovers got a ×), `--panel-width` for a dialog's own width. Drag, tap and close tested by script |
| 8 Empty | B, faint rows | Built: `EmptyState ghost="rows"` or `"chart"`, `rows={n}`. Errors, "module off" and "no matches" keep the old look |

### Batch 2 is built

Also done: the weekly review subtitle has no year (the picker beside it does); Food footers are one row everywhere, the main button wide and the others small
on its left, "Cancel" there is "Back"; Quick add's fields are as high as the unit picker; RULES.md, SKILL.md and `/dev/ui` know `KindIcon`, `SheetActions` and `ghost`.

- At 320 px the Weekly review title still wraps beside the week picker.
- Not run: unit tests, e2e, build, `verify.mjs`. Type check and lint are clean.
  Tests edited but not run: goalText, predictionText, weeks, e2e insights/goals/food/routes-explorer; new: noPx, axis, curve.

### Batch 3: picked and built

Pictures in `kit-choices/` (9 to 14, and `10b-period.png` for round 2); options in `tools/opts3.mjs` and `opts4.mjs`, sheets in `tools/sheet4.mjs`.

- **9A** cards without arrows or a hover look (the cursor is enough); the old faint `--shadow-card` stays, the user wanted it back. Page 22 > section 18 > card and tile title 16.
- **10** stays as it was inside graphs (`PeriodNav`, `DayNav`); everywhere else `PeriodSwitcher` in the page header (Energy balance moved to it). `Stepper` removed: only the gallery used it.
- **11C** black numbers, `Change` in green or orange.
- **12, 14** unchanged: don't touch Food's layout or how full Insights is.
- **13C** real titles, one grey block per card or row (`LoadingCard`, `SkeletonRows`, `MetricTile loading`).

### Batch 4: whole screens, the picks

Pictures `kit-choices/15` to `20` (`tools/opts5.mjs`, `sheet5.mjs`).

- **15 Dashboard, 17 Best efforts, 18 Macro calculator:** unchanged. What the dashboard shows is the user's own choice in its settings.
- **16A Workout page:** back arrow, name and actions on one line, on phones only; desktop stays.
- **19A Weekly review:** two even columns on desktop. **20A Sign-in pages:** kit fields with labels, round button.

### What the user wants, always

- Choices are shown as **rendered pictures on real screens**, three options, one recommended. Read picks literally; change nothing they didn't ask for.
- Never touch the field outline. No "h / min" split time fields. Flat, no heavy shadows. Cards 8px, buttons and chips round, letter marks squircle, navigation square with the green bar on the left.
- `rem` only. Kit styles before page CSS. Little text: counts as fractions ("4/3"), small and grey; explanations behind "?".
- Never propose live workout sessions (ticking off sets, rest timers). Tests, commits and pushes only when they ask. No attribution lines.
- Another session works on calculations in the main checkout: don't edit there; expect conflicts in `src/i18n/locales/*.json`.

### How the pictures are made (`tools/`)

Run from `frontend/bloom` with the app on port 5174: `node <script> <frontend path> <work folder> …`. The work folder needs `state.json`,
a saved Playwright login (not in the repo: log in as the seeded user and save `storageState`).
`opts.mjs` opens the real page and injects each option's CSS/DOM, so no source changes; it writes `opt/<topic>-<option>.png`.
`sheet2.mjs` / `sheet3.mjs` put them side by side with titles. `shots.mjs` photographs pages and popups, `mont.mjs` tiles them,
`drag.mjs` tests the sheet, `hd.mjs` finds wrapped headers, `keys.py` lists missing and unused translations (its path points at the old work folder).

### Next batches

Recheck the points marked "Not rechecked" above. Fun touches last.
Loose ends: GoalChart's own legend, the workout note's dashed line, own-styled bits (`metric-search`, `lift-picker`, `.tooltip`, `panel-empty`, `up-next-empty`), the More menu's half-empty rows, the `_leaflet_pos` error on the activity page.
