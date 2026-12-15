# Area 3: Dashboard and Insights

Walked on 15 Dec 2026, signed in as Frans with `scripts/seed-ui-audit.mjs` data, at 375 (phone, light and dark) and
1440 (desktop). Screens: dashboard, insights index, workouts, weight trend, sleep (no data), weekly review.

References (from memory, no online research this pass):
- Oura / Whoop: home opens on **one readiness score and one recommendation**, then three rings; everything else is a
  tap away. Nothing on the home screen is an editor.
- Apple Health: Summary shows **pinned** metrics only (you choose them); the rest lives under Browse. Metrics with no
  data aren't listed.
- Garmin Connect: "My Day" cards you reorder or hide; each card is one number and a small chart, the same number the
  detail page leads with.

Severity uses Nielsen's scale: 4 blocks, 3 major, 2 minor, 1 cosmetic. Reach: **all** = every user who opens the
page, **some** = a feature subset.

---

## Findings

### D1. The dashboard is 4½ phone screens of tiles, many shown twice · phone · **3**
Reach: all. ![](shots/dash-tiles--phone.jpg) ![](shots/dash-nutrition--phone.jpg)
- **What's wrong:** 3754 px tall at 375: rings, readiness, week, 6 training tiles, goals, technique notes, 3 habit
  tiles, 8 nutrition tiles, 4 body tiles, the year heatmap, recent workouts. Calories and protein appear in the rings
  **and** as nutrition tiles; training this week in the rings, the week strip, the Workouts tile and the Habits
  "Training" tile. Food logging, Energy balance, Expenditure, Protein per kg are Insights tiles copied in.
- **Why it hurts:** nothing stands out, so the dashboard answers no question; the one thing to do today (train? eat
  what?) is lost after the first screen. Repeats make the reader compare numbers that are the same.
- **Fix:** Today first (rings, readiness, today's plan), then a short set of **pinned** tiles (Apple Health style; the
  pin lives in Insights' tile ⋯), then recent workouts. Habits and the heatmap move to Insights/Logbook. Each number
  once.

### D2. Records "this month" says 7 on the dashboard and 9 in Insights · both · **3**
Reach: all. ![](shots/dash-tiles--phone.jpg) ![](shots/insights-goals--phone.jpg)
- **What's wrong:** both tiles read "Records · Last 6 months"; the dashboard says **7 this month**, Insights **9 this
  month**. Similar drift: Bench Press 1RM is "12 weeks" on one and "6 months" on the other; Volume "this month" on one,
  "this week" on the other.
- **Why it hurts:** two numbers for one fact and the user trusts neither.
- **Fix:** one tile definition per metric (period, number, label) shared by both pages; check which records count is
  right (likely PRs vs. per-exercise firsts).

### D3. Volume reads "1051.3 tonnes" (no separator, truncated) · phone · **2**
Reach: all lifters. ![](shots/dash-tiles--phone.jpg) ![](shots/review-week--phone-dark.jpg)
- **What's wrong:** the dashboard tile shows "1051.3 tonnes t…" cut by the tile; the weekly review writes "1,043.6 t",
  Insights "6,991 kg". Three formats for one unit. (The seed's week of 7 Dec is deliberately huge, which is how it
  showed.)
- **Why it hurts:** a big number without a separator is hard to read and the label is cut.
- **Fix:** one volume formatter: kg below 10 t, then "1,051 t" (thousands separator, no decimals over 100 t), the
  short unit everywhere.

### D4. A rich-text editor in the middle of the dashboard · phone, desktop · **2**
Reach: all. ![](shots/dash-notes-habits--phone.jpg) ![](shots/dash--desktop.png)
- **What's wrong:** "Technique notes" is an empty bold/italic/list editor card between Goals and Habits; on desktop it
  spans the width.
- **Why it hurts:** a dashboard shows, it doesn't edit; an empty box is the biggest thing on the screen.
- **Fix:** notes go with the exercise (logbook / exercise page) and show in the logger; on the dashboard at most one
  line ("2 cues for today's lifts") when there are notes.

### D5. A six-month-old "Goal reached" leads both pages · phone, desktop · **2**
Reach: anyone who reached a goal. ![](shots/dash-top--phone.jpg) ![](shots/insights-goals--phone.jpg)
- **What's wrong:** "Goal reached: Bench Press 60 kg · On 1 Jun" is the first card on the dashboard and on Insights,
  in December. Insights then shows the same goal again as a "Reached 100%" card.
- **Why it hurts:** a stale celebration pushes today's data down; the duplicate looks like a bug.
- **Fix:** the banner shows for a week after the date (or until "Nice"); reached goals collapse into "1 reached" under
  Goals.

### D6. Insights opens on Goals, charts below the fold · phone · **2**
Reach: all. ![](shots/insights-goals--phone.jpg)
- **What's wrong:** four goal cards (one missed with Extend/Archive buttons) fill the first phone screen; Training
  starts at the bottom edge.
- **Why it hurts:** Insights is for looking at trends; managing goals is a task of its own.
- **Fix:** Goals as one compact row of progress chips (tap opens the goal), or after the metric groups.

### D7. Empty metrics shown as tiles and full charts · phone · **2**
Reach: users without a health source. ![](shots/insights-sleep-empty--phone-dark.jpg)
- **What's wrong:** Insights lists Sleep "No sleep data", VO2 max, Blood oxygen, Respiratory rate "No data from a
  health source", Steps "today" with no number. The sleep page draws an empty chart with legend, period switch and
  "Average –".
- **Why it hurts:** four dead tiles in a row read as broken; the empty chart has controls that do nothing.
- **Fix:** hide metrics without data behind one "Connect a source for sleep, VO2 max and more ›" row; the empty detail
  page is a short empty state with the connect button, no chart chrome.

### D8. Readiness half empty before it's ready · phone · **1**
Reach: new users, users without sleep/steps. ![](shots/dash-top--phone.jpg)
- **What's wrong:** "Baseline still building" with four tiles, two "— not in yet", two "baseline: day 10 of 14".
- **Fix:** while building, one line: "Readiness starts in 4 days (HRV and resting HR so far)".

### D9. Small copy and number issues · both · **1**
Reach: all. ![](shots/insights-workouts--phone-dark.jpg)
- "Average per week 1.3 **workout**" (plural); Macros tile "323 · 237 · 423 g" without P/C/F; recent workouts' dates
  wrap to two lines ("Monday, 14 / December 2026") where "Mon 14 Dec" fits; Steps tile "– today".

---

## What the area should become
1. The dashboard answers "what now?" on one screen: today's rings, readiness in a line, today's plan; then the tiles
   you pinned; then recent workouts.
2. Insights is the one place for every metric, each defined once and shown the same way on both pages, with metrics
   that have no data folded into a single "connect" row.
