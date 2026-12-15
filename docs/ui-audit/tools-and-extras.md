# Area 5: Leaderboard, year in review, calculators, import, docs, methods

Walked on 15 Dec 2026 as Frans with `scripts/seed-ui-audit.mjs` data, at 375 (light, parts in dark), 320 (overflow
and hit boxes), 768 (1RM and year only) and 1366 (leaderboard, year, macros, import, docs). Server errors were faked in
the browser. The import was walked up to the review step; nothing was imported.

References:
- Strava Year in Sport: a swipeable pack of cards, each one shareable, with a year-over-year comparison
  ([9to5Mac](https://9to5mac.com/2026/12/11/strava-revamps-its-annual-fitness-recap-with-new-insights-collectible-cards-more/)).
- Hevy: [reads Strong's CSV directly](https://help.hevyapp.com/hc/en-us/articles/35687878672663-Tutorial-Log-Previous-Workouts-and-Import-CSV);
  its [leaderboard](https://www.hevyapp.com/features/gym-leaderboard/) is per exercise and a tap opens the workout;
  its [monthly report](https://www.hevyapp.com/features/monthly-report/) is made of share slides.
- 1RM tables: reps against % of 1RM
  ([NSCA](https://dxpprod.nsca.com/contentassets/61d813865e264c6e852cadfe247eae52/nsca_training_load_chart.pdf)).

Severity uses Nielsen's scale: 4 blocks or breaks, 3 major, 2 minor, 1 cosmetic. Reach: **all** = everyone who opens
the page, **some** = a subset.

## Ranked

**Status (15 December 2026): all 26 are fixed.** The text below describes the pages as they were. Y1, Y2 and L1 also change
the API, so they only show once the server is rebuilt.

| # | Sev | Page | Finding | Reach |
|---|---|---|---|---|
| I1 | **4** | Import | A `Weight (kg)` column is ignored and every set is saved as 0 kg | some |
| M1 | **3** | Macros | Uses a formula for maintenance while Bloom has measured 1,800 kcal: about 1,000 too high | some |
| I2 | **3** | Import | Files from Strong and Hevy are refused | all newcomers |
| I3 | **3** | Import | "Imported as suggested" creates a duplicate exercise instead of using the suggestion | some |
| Y1 | **3** | Year | "So far" is compared with the whole of last year | all |
| Y2 | **3** | Year | "Time logged" says 8 h 48 m for 120 workouts | all |
| L1 | **3** | Leaderboard | One mistyped set wins the month | all |
| L2 | **2** | Leaderboard | With one person it shows the same result three times | some |
| L3 | **2** | Leaderboard | Nothing opens: no way to see what is behind a score | all |
| Y3 | **2** | Year | Hard to find: the only link is in the weekly review | all |
| Y4 | **2** | Year | The share image doesn't look like Bloom and skips the best parts | some |
| Y5 | **2** | Year | Records are a list of 18 with no highlight | all |
| E1 | **2** | Leaderboard, year | A failed load is a red bar with no retry | some |
| M2 | **2** | Macros | Choosing your sex saves to your profile; weight and height don't | some |
| M3 | **2** | Macros | Two protein amounts for one target: 128 g and 130 g | all |
| M4 | **2** | Macros | On phones the result sits under a full screen of form | all |
| R1 | **2** | 1RM | The estimate is shown up to four times before the table | all |
| R2 | **2** | 1RM | Starts empty although Bloom knows your last lift | all |
| I4 | **2** | Import | Accepted formats look like buttons, and their explanation is hover-only | all |
| I5 | **2** | Import | Page built outside the kit: buttons, stat boxes, checkboxes, confirm | all |
| D1 | **2** | Import docs | 20 phone screens, mixing a user guide with an API reference | some |
| D2 | **2** | Import docs | Leaves out the weight log and MacroFactor, and Back goes to the logbook | some |
| T1 | **2** | Methods | Covers training load and insights only, and is hard to reach | some |
| A1 | **2** | Import, leaderboard | Dark mode: green text and the import button miss 4.5:1 | some |
| K1 | **1** | Leaderboard, year, 1RM, macros | Hand-built switchers and segmented controls | all |
| C1 | **1** | Leaderboard, year | Wording and number formats | all |

---

## Import

### I1. A `Weight (kg)` column is ignored and every set is saved as 0 kg · all widths · **4**
Reach: some, everyone who writes or edits their own CSV. ![](shots/import-review-zero-weight--phone.jpg)
- **What's wrong:** the importer only knows a column named exactly `Weight` (`parseTable` in
  `export/importData.ts`). I gave it `Weight (kg)` with 80 and 60. The match step showed "? kg × 8", the review showed
  "0 × 10", and "Log sets without a weight as bodyweight (0 kg)" was already ticked. No warning names the column.
- **Why it hurts:** one tap on Import stores a whole history at 0 kg, which ruins volume, records and 1RM.
  Bloom's own export has a `Volume (kg)` column, so `Weight (kg)` is an obvious guess.
- **Fix:** accept `Weight (kg)`, `Weight (lbs)`, `weight_kg` and `weight_lbs`, taking the unit from the name. List the
  columns that weren't used at the top of the review. Leave the 0 kg option off when no set in the file has a weight.

### I2. Files from Strong and Hevy are refused · all widths · **3**
Reach: everyone who switches from another app. ![](shots/import-strong-rejected--phone.jpg)
- **What's wrong:** a file with Strong's column names (`Workout Name`, `Exercise Name`) gets "This doesn't look like a
  Bloom export". Hevy's column names aren't in the importer either (read in the code, not tried with a real export).
- **Why it hurts:** importing your history is the first thing a switcher does. They are told to rename columns by hand.
- **Fix:** recognise both by their header, as already happens for MacroFactor, and map them to Bloom's columns. Hevy
  reads Strong's file without any editing. Change the error to name the columns it found and the ones it needs.

### I3. "Imported as suggested" creates a duplicate exercise · all widths · **3**
Reach: some, anyone who skips the checks. ![](shots/import-match--phone.jpg)
- **What's wrong:** "Bench Press (Barbell)" shows "Suggested: Bench Press". If you don't open it, the footer says "they
  import as shown", then "imported as suggested", but the review counts it as a **new** exercise. Only very strong
  matches are used automatically (`initialChoices`), and the list just says "Needs a look" for both cases.
- **Why it hurts:** your bench history ends up split over two exercises, so records and trends are wrong.
- **Fix:** put the outcome in each row: "→ Bench Press" or "→ New exercise", with a one-tap switch. Drop "as suggested".

### I4. Accepted formats look like buttons and explain themselves only on hover · phone · **2**
Reach: all. ![](shots/import-file--phone.jpg)
- **What's wrong:** five `Chip`s under "Choose file" do nothing when tapped. What each one needs ("Date, Workout and
  Exercise are required") is in a `title`, which phones never show. "Drop a file" is also the heading on phones.
- **Fix:** replace the chips with one line ("CSV, Excel, Bloom backup, weight log or MacroFactor") and an `InfoHint`
  with the details. Use "Choose a file" as the phone heading.

### I5. The page is built outside the kit · all widths · **2**
Reach: all. ![](shots/import-exercises--phone.jpg)
- **What's wrong:** own buttons (`imp-btn`, `imp-link`), bordered stat boxes next to borderless cards, browser-blue
  checkboxes, and an inline confirm for undo. On phones Back is centred, with the main button left-aligned below it.
- **Fix:** `Button`, `StatGrid`, `Switch`, a `Sheet` for confirming an undo, and one right-aligned action row.

## Macro calculator

### M1. Maintenance is a formula even when Bloom has measured it · all widths · **3**
Reach: everyone who logs food and weight. ![](shots/macro-result--phone.jpg)
- **What's wrong:** the page says maintenance is 2,780 kcal. Bloom's own expenditure estimate for Frans is **1,800**
  (medium quality) and today's target is 2,150. The page mentions neither. "Use as my plan" saves the goal, after which
  the weekly check-in works from the measured number, so you don't get the target you accepted. (That last part is from
  the code and `.agents/docs/nutrition.md`; I didn't press the button.)
- **Why it hurts:** the two numbers are almost 1,000 kcal apart. Someone eating to this page's number gains weight.
- **Fix:** start from the measured expenditure when its quality is medium or better: "Maintenance 1,800, measured from
  your log", with the formula behind the ⓘ. Show the current target next to the new one before saving.

### M2. Choosing your sex saves to your profile, weight and height don't · all widths · **2**
Reach: some. ![](shots/macro-top--phone.jpg)
- **What's wrong:** three fields are a scratchpad and the fourth writes to your profile, with no sign of either. If
  that save fails, nothing is shown.
- **Fix:** make all four local, and offer one "Save to profile" link when they differ from what is stored.

### M3. Two protein amounts for one target · all widths · **2**
Reach: all.
- **What's wrong:** the form says "128 g a day", the result says 130 g (rounded to 5).
- **Fix:** remove the line under the protein choice. The result already says it.

### M4. On phones the result sits under a full screen of form · phone · **2**
Reach: all. ![](shots/macro-top--phone.jpg)
- **What's wrong:** weight, height, body fat and sex are opened up whenever sex is missing, although body fat is
  enough to calculate with. "Use as my plan" comes after a full screen. The sticky bar does keep the total in view.
- **Fix:** keep "You" folded into its `StatGrid` when a target can be worked out, so the form is goal, protein, activity.

## Year in review

### Y1. "So far" is compared with the whole of last year · all widths · **3**
Reach: all, until 31 December. ![](shots/year-top--phone.jpg)
- **What's wrong:** the server always compares the full calendar year with the 365 days before it
  (`GetYearInReview.cs`), and the page says "1,113.3 t in 2025". In March this puts two months against twelve.
- **Why it hurts:** every unfinished year looks like a collapse. The footnote that explains it speaks of "the stretch
  of equal length", which hides the problem instead of naming it.
- **Fix:** for the current year compare with the same dates last year ("by 15 Dec 2025"). Hide the percentage when last
  year's number is tiny: distance now reads "↑ 7638%". Then drop the footnote.

### Y2. "Time logged" says 8 h 48 m for 120 workouts · all widths · **3**
Reach: all who lift.
- **What's wrong:** only sets with a duration count, so strength sessions add almost nothing: 4 minutes per workout.
  The small print "from set durations" doesn't say that. The number is also on the share image.
- **Why it hurts:** it is plainly wrong to the person who did the training, and makes them doubt the other totals.
- **Fix:** show cardio time under that name, or estimate strength time the way `/methods` does (3 minutes a set) and
  mark it "about". Otherwise leave the tile out.

### Y3. Hard to find · all widths · **2**
Reach: all.
- **What's wrong:** the only link is at the bottom of the weekly review. It isn't in the menu or on the dashboard.
- **Fix:** add it to the Logbook's ⋯ menu, and show a dashboard card from mid-December to mid-January, when Strava
  releases its own recap.

### Y4. The share image doesn't look like Bloom and skips the best parts · share image · **2**
Reach: some. ![](shots/year-share-card--phone.jpg)
- **What's wrong:** serif numbers and bordered boxes from an older style, no heatmap and no record. You can't see it
  before saving; the card only describes it in three lines of text.
- **Fix:** show the image itself with Save and Share under it. Redraw it with the app font, the heatmap and one
  highlight. Use the kit `Button` (it still uses the old `text`/`style` props).

### Y5. Records are a list of 18 with no highlight · all widths · **2**
Reach: all.
- **What's wrong:** records are listed by date with equal weight, and the test set of 9,999 kg ("+9,899 kg") sits
  among them. They take about a third of the page's length on a phone.
- **Fix:** show the three biggest gains and a "See all 18" `Button`. Link each one to its workout.

## Leaderboard

### L1. One mistyped set wins the month · all widths · **3**
Reach: everyone on the server. ![](shots/leaderboard--phone.jpg)
- **What's wrong:** Frans has 1,050.6 t this month, nearly all from one seeded set of 100 × 9,999 kg. Bloom accepts it
  without a question, and it counts in full. The set is test data, but an extra zero does the same.
- **Why it hurts:** a shared ranking is only fun while it is believable, and others can't see or correct the mistake.
- **Fix:** ask "9,999 kg, is that right?" in the logger when a weight is far above your record, and leave sets above a
  sane limit out of the ranking. Consider "New PRs" or "Active days" as the default, since volume favours heavy people.

### L2. With one person it shows the same result three times · all widths · **2**
Reach: servers with one or two active people. ![](shots/leaderboard--desktop.jpg)
- **What's wrong:** 1050.6 t is in the total, on the podium and in the ranking. The podium takes 250 px on phones to
  say you are first of one. With three or more people the top three still appear twice.
- **Fix:** podium from three people, with the list starting at fourth place. Below that, only the list.

### L3. Nothing opens · all widths · **2**
Reach: all.
- **What's wrong:** rows and podium places aren't links, so "8 PRs" can't be checked or admired.
- **Fix:** open a `Sheet` with the person's records and active days for the month, limited to what they share. Hevy
  opens the workout behind the number.

## 1RM calculator

### R1. The estimate is shown up to four times · phone · **2**
Reach: all. ![](shots/onerm-filled--phone.jpg)
- **What's wrong:** 112.9 kg is in the sticky bar, the result, "Recent best" and "All-time best", and again as "Record"
  in the chart. The sticky bar is there from the start, 300 px above the same number.
- **Fix:** show the sticky bar only once the result has scrolled away. Show "All-time best" only when it differs.

### R2. Starts empty although Bloom knows your last lift · all widths · **2**
Reach: all with a logged lift. ![](shots/onerm-empty--phone.jpg)
- **What's wrong:** you get two dashes, an empty table card and a dashed box offering your last lift.
- **Fix:** fill in the last lift right away; the × in the exercise field already clears it.

The table itself is good: it marks your own set, fits at 375 and 320, and shows % of 1RM like the standard charts.

## Import docs

### D1. A user guide and an API reference in one page · phone · **2**
Reach: some. ![](shots/import-docs--phone.jpg)
- **What's wrong:** 15,900 px at 375, about 20 screens and 3,000 words. Someone with a spreadsheet has to pass JSON
  schemas, HTTP status codes and curl examples. Eleven section chips take up four rows.
- **Fix:** split it in two: "Import a file" (columns, allowed values, one example) and "API". On phones turn the chips
  into one `Select`.

### D2. Leaves things out, and Back goes to the wrong place · all widths · **2**
Reach: some.
- **What's wrong:** it says import takes three kinds of file, while the import page lists five: the weight log and
  MacroFactor aren't explained. It opens in a new tab, where Back leads to the logbook, not to the import.
- **Fix:** add both formats. Open it in the same tab, or drop the Back button in a new one.

## Methods

### T1. Covers two topics and is hard to reach · all widths · **2**
Reach: some. ![](shots/methods--phone.jpg)
- **What's wrong:** "How Bloom works things out" covers session load, fitness and form, TRIMP and insights. 1RM,
  expenditure, readiness and predictions aren't there. The only links are on the Load page and inside an insight. It
  also names server settings (`TrainingLoad:FitnessDays`), which mean nothing to a reader.
- **Fix:** add a short section per missing formula and link each ⓘ to its section. Move the settings to the server docs.

## Across these pages

### E1. A failed load is a red bar with no retry · all widths · **2**
Reach: some. ![](shots/year-error--phone.jpg)
- **What's wrong:** leaderboard and year in review show one line and an empty page. On phones the year's bar also
  touches both screen edges.
- **Fix:** the kit `EmptyState` with "Try again".

### A1. Dark mode contrast · all widths · **2**
Reach: dark mode users. ![](shots/leaderboard--phone-dark.jpg)
- **What's wrong:** the rank number and the active step number measure 3.6:1, white on the import button 3.8:1; the
  rule is 4.5:1.
- **Fix:** use the lighter green the links already use for text, and darken the button's background.

### K1. Hand-built switchers and segmented controls · all widths · **1**
Reach: all.
- **What's wrong:** the month and year switchers are square boxes, against pills everywhere else. The leaderboard, 1RM
  and macro pages write their own `.segmented` markup instead of using `Segmented`.
- **Fix:** one `PeriodSwitcher` in the kit (the weekly review needs it too) and `Segmented` for the rest.

### C1. Wording and number formats · all widths · **1**
Reach: all. ![](shots/leaderboard-no-prs--phone.jpg)
- **What's wrong:** "No new prs were recorded" and "Nothing has bloomed yet"; 1050.6 t here but 1,606.6 t in the year
  review; "Days are counted in UTC"; page titles "Macros" and "One rep max" for menu items "Macro calculator" and "1RM
  calculator".
- **Fix:** "No new PRs in November", one shared formatter, no UTC note, and the same name in the menu and the title.

## What the area should become
1. **An import you can trust:** it reads Strong and Hevy, never drops a column silently, and shows per exercise what
   will happen.
2. **One number for energy:** the macro calculator and the weekly check-in start from the same expenditure.
3. **A year in review worth sharing:** fair comparisons, a few highlights and an image you see before you save it.
4. **A leaderboard that works for two people:** a plain list with something behind every row.
5. **Documentation where the question comes up:** every ⓘ links to its method, and the API reference is on its own.

## Not covered here
- Leaderboard with several people: the podium and "your rank" card were judged from code and one user.
- A finished import, its undo and the import history; MacroFactor, Excel and JSON files; the date and unit questions.
- The result of "Use as my plan", because it changes the targets.
- 1024 px, and 768 for anything but 1RM and the year; screen readers and keyboard use.
- The second opinion from `.agents/agents/ui-reviewer.md`.
