# Area 1: Logbook and workout logging

Walked on 13 Dec 2026, signed in as Frans with `scripts/seed-ui-audit.mjs` data, at 375 (phone), 768 (tablet, dark) and
1366 (desktop). Screens: logbook list, log detail (strength, supersets, cardio with route), heart-rate row, set-peak
editor, the logger (draft from a template), "Log a workout" sheet, inbox, activity page, templates, programs.

References:
- Hevy: you tick each set, which starts the rest timer, and **Finish** stays top right
  ([tutorial](https://www.hevyapp.com/hevy-tutorial/), [rest timer](https://www.hevyapp.com/features/workout-rest-timer/),
  [track workouts](https://www.hevyapp.com/features/track-workouts/)).
- Strava: map and stats on one screen, a summary panel that stays put, splits next to the map, and distance/time on
  the x-axis ([run activity pages](https://support.strava.com/hc/en-us/articles/216919567-Run-Activity-Pages),
  [2025 redesign](https://the5krunner.com/2025/07/16/strava-app-redesign/),
  [activity view](https://medium.com/on-strava/improving-activity-view-on-strava-s-mobile-app-43ccec729746)).

Severity uses Nielsen's scale: 4 blocks, 3 major, 2 minor, 1 cosmetic. Reach: **all** = every user who logs,
**cardio** = anyone with routes, **some** = a feature subset.

---

## Fixed in this pass
All findings except L4 (no rest timer, by choice) and L13 (dropped). How each landed:
- **L1** Touch rows are 44 px; the × is mouse-only; swipe a row left for **Remove**; every removal has an **Undo** toast.
- **L2** A draft counts only sets you typed into: "Volume –" and "Sets 0 / 19" until the first set.
- **L3** One label, **Save**, in the header and the floating button.
- **L5** The logbook header's + hides on phones; the tab bar's + is the one primary.
- **L6** **Empty workout** first, template names clamp to two lines, the help text is gone.
- **L7/L8** Each exercise with a GPS track shows its map in its own card, under the title, with **Analysis ›** to that
  track's own analysis (the backend now keeps a route per exercise; `/activities/{id}?exercise=N`). A log with one track
  leads with its tiles: Distance, Time, Pace, Elevation, Avg HR. The track's distance replaces the typed one (it said
  8.2 km on a set while the track measured 8.83 km): **Distance from GPS track**, a logging aid, on by default. Set
  distance is shown in km, not metres.
- **L9** The list counts working sets, like the Sets tile.
- **L10** The date input stays; a **Time** button adds an optional time. Older dates read "5 Dec" (year only when not this year).
- **L11** Three or more linked exercises read "Circuit".
- **L12** Nothing added reads **BW**, not "0 kg".
- **L14/L15** Peak markers count per exercise (1 2 3 · 1 2 3) like the tiles; the open row drops its duplicate summary;
  "✓ Confirmed" sits next to Edit peaks.
- **L16** "Reset to Bloom's guess".
- **L17–L20** Splits show Pace only; Best efforts' Show is a kit pill; the activity is titled by the workout's name with
  sport · date · time under it; zones fill the card with a share bar per zone, the note behind ⓘ.
- **L21** Log and Merge in the inbox show a toast with **View**; Dismiss shows one with **Undo** (new `reopen` endpoint).
  A logged item is undone by deleting its workout. Strava imports land in the inbox too (new connections start in
  "Ask me"), and its rules (Ask me / Log automatically / Don't fetch) sit under Strava in Connections, like Google's.
- **L22** A workout whose real time is known (recording or GPS track) only matches when it actually overlaps
  (`LoggedWorkout.KnownTimeSpan`, 10 min slack); hand-logged workouts keep the wide window. Wording: "Same time as …".
- **L23** Two lines per row; Merge replaces Log when it overlaps; Dismiss and "Log as a new workout" sit in ⋯.
- **L24** A failed log shows its reason on the row.
- **L25** **New template** is a draft on this device until Save (Draft badge, Discard draft), like the logbook.
- **L27** Without a stored choice, Bloom follows the system's light/dark setting, live.
- **L28** The mic's grey disc was its hover state; no change needed.
- **L29** A revoked Strava token answers 409 "Reconnect Strava in your profile" instead of 500; the app remembers it for
  Profile → Connections (area 4 shows it).
- **L30 (new, 4)** Opening a GPS log after a reload made it look edited, and Save would have **dropped its route**: the
  cached logs leave tracks out and the editor never took them in. Fixed in `LogDetail` and `LogExerciseCard`.

### L26 Programs: its own task
You want the program to be the plan you follow: X weeks building up (RIR falling, maybe reps), a deload week, each day
rest or a template, and starting a template from the active program fills in that week's RIR and reps but no weight;
shareable like templates. Bloom already stores most of it (`ProgramWeekData`: RIR and set changes per week, deload;
`adjustTemplate` applies them when you start). Research
([Jefit mesocycles](https://www.jefit.com/blog/what-is-mesocycle-training-periodized-strength-gains),
[Liftosaur RPE ramp](https://www.liftosaur.com/p/4a7cf15),
[Hevy programs, up to 18 weeks](https://www.hevyapp.com/compare/boostcamp/)) and suggestions:
1. **Block presets:** Hypertrophy (RIR 3 → 2 → 1 → 0, then deload: RIR +3, sets −40 %), Strength (reps 8 → 6 → 4 → 3,
   RIR 2 → 1, then deload), Custom. Each week is a tile: "RIR 2 · +1 set", "Deload".
2. **Reps per week** (new `repsDelta`, backend + API), so strength blocks can drop reps as RIR falls.
3. **Plan the week:** seven rows, each Rest or a template (kit Select), the order you train in.
4. **Follow it:** the Programs page leads with "Up next" and one Start (mockup A), a 7-day strip of done/missed/rest;
   Start opens the logger with that week's reps, sets and RIR and the weight fields empty.
5. **Share:** export/import a program with its templates, reusing the template share format.
Built in this pass (after design rounds): RIR per week (or the template's), reps and sets per week, deload, presets,
the week strip and today's workout, sharing with templates (an import that fails takes its templates back out).

## Logger (draft, phone)

### L1. Set fields are 33 px tall, and "remove set" is a 28 px × right next to them · phone · **3**
Reach: every set, every gym session. ![](shots/logger-draft--phone.jpg)
- **What's wrong:** on a touch screen the reps, weight and RIR inputs are 33 px tall (71 px wide for RIR). The row's
  × (28 px) sits next to the RIR field, with no undo.
- **Why it hurts:** this is the one screen you use one-handed and sweaty between sets. A tap that misses RIR
  deletes the set.
- **Fix:** under `@media (pointer: coarse)`, set inputs to `2.75rem` (44 px). Move "remove set" into the row's ⋯ /
  swipe (Hevy: swipe left to delete) or the set-type menu. Any delete gets an undo toast.

### L2. Volume "6.8 t ↑42%" before a single set is done · phone and desktop · **3**
Reach: every draft started from a template or last session. ![](shots/logger-draft--phone.jpg)
- **What's wrong:** the summary counts the grey placeholder numbers (last time's values) as done work. A fresh draft
  already claims 6.8 t and +42 %.
- **Why it hurts:** the number lies, and the "+42 %" praise means nothing because nothing has been lifted yet.
- **Fix:** count only sets with something typed (the same rule the save uses). Show "–" until the first set, and
  the trend only once the session has data.

### L3. Save floats over the cards once you scroll · phone · **2**
Reach: all. ![](shots/logger-floating-save--phone.jpg)
- **What's wrong:** "Save" in the header becomes a floating "Save log" pill that covers the top-right of whichever
  card is under it (the "Add set / Note" row in the shot). The two buttons also have different labels.
- **Fix:** Use one label everywhere (Save, or
  Finish).

### L4. No rest timer, no "set done" tick · phone · **3 (feature gap)**
Reach: all lifters.
- **What's wrong:** Bloom's model is "leave it empty to keep the grey number". Nothing confirms a set as done, and
  no rest timer runs. Hevy and Strong are built around tick → timer.
- **Why it hurts:** mid-workout you can't see what's done versus planned, and you need a second app for rest.
- **Fix (structural, ask first):** a tick per set that commits the placeholders, plus an optional rest timer in the
  sticky bar. Kept out of this pass unless you want it; proposed as its own task.

### L5. Two green "+" buttons on every phone page · phone · **2**
Reach: all phone users. ![](shots/logbook-list--phone.jpg)
- **What's wrong:** the header "+" and the tab bar's centre "+" both open "new". That breaks RULES §2 (one primary
  per view).
- **Fix:** at ≤768, hide the header's primary (the tab-bar "+" is the primary), or make it `soft`.

## Log a workout sheet (phone)

### L6. The template grid wraps long names to 4 lines and highlights a tile for no stated reason · phone · **2**
![](shots/log-a-workout-sheet--phone.jpg)
- **What's wrong:** tiles take the height of the longest name. "Push" is tinted with no label saying why (last
  used? next in program?). "Create workout" (empty session, the most common start in Hevy) sits under the grid.
  The two-line help text at the bottom repeats what the logger shows.
- **Fix:** clamp names to 2 lines with an ellipsis. If a tile is suggested, say so ("Next in UI audit block").
  Put "Empty workout" first. Drop the footer text, or put it behind an ⓘ.

## Log detail (read and edit)

### L7. A cardio log hides its route behind a one-line strip · desktop and phone · **3**
Reach: every cardio log with GPS. ![](shots/logbook-cardio-route--desktop.jpg)
- **What's wrong:** the log shows Distance, Time and "Effort: Rate". The map, pace, elevation and heart rate are
  behind a small "8.83 km 42m 0s +48 m Analysis ›" strip under a set table. Strava leads with the map and a
  summary panel.
- **Fix:** for a log with a route, show a map preview tile (the polyline is already in `/routes/polylines`) at the
  top, linking to the activity page. Add the summary tiles Pace, Elevation and Avg HR next to Distance and Time.

### L8. Three numbers for one distance · cardio log · **3**
Reach: every GPS log whose typed distance differs from the track. ![](shots/logbook-cardio-route--desktop.jpg)
- **What's wrong:** the tile says 8.2 km, the set row says "8200 m", and the route strip says 8.83 km.
- **Why it hurts:** RULES §6b: one number per fact. Which one counts for goals and records?
- **Fix:** when a route exists, its distance is the fact. Show it in the tile, and show the set in km (the unit
  it was logged in, not metres).

### L9. Sets count disagrees: list says 22, the tile says 20 · desktop · **2**
![](shots/logbook-log-top--desktop.jpg)
- **What's wrong:** `LogSidebarCard` counts every set (warm-ups included). The Sets tile leaves warm-ups out.
- **Fix:** use the same rule in both (working sets, as the tile does), via one shared helper.

### L10. Three date formats on one screen · all · **2**
![](shots/logbook-log-top--desktop.jpg)
- **What's wrong:** the list says "Yesterday" / "4d ago" / "Dec 5, 2026". The detail shows a numeric date input,
  "12/12/2026", with no time. The activity page says "Saturday, 12 December 2026".
- **Fix:** one formatter. In the detail header, show "Sat 12 Dec · 18:30" as a button that opens the date and
  time picker. The list keeps relative dates up to a week, then "5 Dec". make a picker for desktop easy to use, time is optional, i don't use it often

### L11. A group of three is labelled "Superset" · desktop · **1**
![](shots/logbook-circuit-label--desktop.jpg)
- **Fix:** call 3+ exercises a "Circuit" (Hevy: giant set). The data already knows the group size.

### L12. Bodyweight sets read "0 kg" · desktop · **2**
- **What's wrong:** Dip with nothing added shows "0 kg" under a "BW ± KG" header, which reads as zero load.
- **Fix:** show an empty field with a "BW" placeholder. Only show "+10" / "−20" when weight is added or assisted.

## Heart-rate row and set-peak editor

### L14. Peak markers count 1–6, the tiles count Set 1–3 per exercise · desktop · **2**
![](shots/logbook-heart-rate--desktop.jpg)
- **What's wrong:** marker "4" is Barbell Row set 1. Nothing links the two.
- **Fix:** label markers like the exercises (A1, A2… or the exercise initial + set), or colour-band the chart per
  exercise. Hovering a tile highlights its marker.

### L15. The expanded row repeats its own header · desktop · **1**
- **What's wrong:** "Heart rate avg 117 · max 150 bpm" sits right above big "Average 117 bpm" and "Highest
  150 bpm". "Each set's peak is confirmed." is a loose sentence.
- **Fix:** when the row is open, drop the summary from the header. Make "confirmed" a small check chip next to
  "Edit peaks".

### L16. The peak editor holds up · **keep**
![](shots/peak-editor--desktop.jpg)
"This exercise / Whole session", 1 of 6 with Back/Next, and tiles that match the row. Small things: "Bloom's guess"
should say "Reset to Bloom's guess"; disabled "Back" is too faint.

## Activity page (route)

### L17. Splits list Pace and Time with the same numbers · desktop · **2**
![](shots/activity-splits--desktop.jpg)
- **Fix:** for whole-km splits, show Pace only (Strava: Km · Pace · Elev · HR). The partial last split keeps its
  time.

### L18. "Show" buttons in Best efforts are square · desktop · **2**
- **Fix:** kit `Button size="sm" variant="soft"` (a pill). RULES §2: no square buttons.

### L19. The page title is the exercise ("Outdoor run"), not the workout's name ("Morning run") · **2**
- **Fix:** title = workout name, subtitle = sport · date · time.

### L20. The zones table fills 40 % of the card with a long note under it · desktop · **1**
- **Fix:** zone rows as a full-width bar list (zone name, bar, time, %), and the note behind an ⓘ.

## Inbox

### L21. Logging from the inbox gives no confirmation and no undo · phone · **3**
Reach: everyone with a connection.
- **What's wrong:** tap Log and the row just disappears. You don't know where it went or how to take it back.
- **Fix:** toast "Logged Lunch Run · View · Undo" (the kit toast pattern), with Undo calling dismiss on the new
  workout.

### L22. "Matches …" offers to merge a ride into a run · phone · **3**
![](shots/inbox--phone.jpg)
- **What's wrong:** `ActivityInbox.Overlapping` matches any workout whose *start* falls in a window around the
  activity, whatever its sport and length. "Commute ride 09:10 · Matches Morning run at 08:00" (the run ended at
  08:42).
- **Fix:** match on overlapping time ranges (start..end) and compatible kinds. Word it as "Same time as
  Morning run" rather than "Matches".

### L23. Rows are cramped: time cut off, source wraps, Merge on its own line · phone · **2**
![](shots/inbox--phone.jpg)
- **What's wrong:** "Strength training 19:…", "Google Health" on a second line, and the orange dot + "Matches…" on
  a third. Log and × crowd the title.
- **Fix:** two lines per row. Line 1 is the name (ellipsis). Line 2 is time · duration · distance · HR. The source
  becomes an icon, and the match becomes a chip "Merge with Morning run" that replaces Log as the row's action.

### L24. An unmapped activity is a dead end · phone · **2**
![](shots/inbox-dead-end--phone.jpg)
- **What's wrong:** "Bloom has no exercise for 'Running', so this can't be logged." It's a banner at the top of
  the page with no way forward. (Real syncs map names first, so this is rare. Hand-ingested or new sport types hit
  it.)
- **Fix:** show the error on the row with "Choose exercise" (the exercise picker), then log.

## Templates and programs

### L25. Two primaries, and the selected template isn't in the URL · desktop · **2**
![](shots/templates--desktop.jpg)
- **What's wrong:** "New template" and "Log workout" are both green. Picking a template keeps the URL at
  `/templates`, so refresh and back lose it.
- **Fix:** "New template" implements a draft system like logbook does.

### L26. Programs repeats its name, and you can only reach it from Templates · desktop · **2**
![](shots/programs--desktop.jpg)
- **What's wrong:** "UI audit block" is the card's label and the list row's title. The page has no back link.
- **Fix:** PageHeader with back to Templates. The program card's title shows week and status ("Week 2 of 3 ·
  Running"). Drop the duplicate row when there's only one program. The whole Program UI needs to be redesigned for Desktop and phone formats, was never done properly

## Cross-cutting

### L27. Dark mode ignores the system setting · all · **2**
- **What's wrong:** `DarkModeContext` reads only `localStorage.theme`. A first visit on a dark phone is light.
- **Fix:** when nothing is stored, follow `prefers-color-scheme` (and listen for changes). The toggle stores an
  override.

### L28. Dark mode: the quick-log mic is a light-grey disc · tablet dark · **2**
![](shots/logbook-dark--tablet.jpg)
- **Fix:** kit `Button iconOnly variant="soft"`, which has dark tokens.

### L29. A failed Strava sync is silent (500) · all · **2**
- **What's wrong:** with an expired or revoked token, `POST /strava/sync` returns 500 on every app load, and the
  user is never told.
- **Fix:** the API answers 409 "reconnect needed" and marks the connection. The inbox link and Profile →
  Connections show "Reconnect Strava". (Backend + UI; see area 4.)

---

## What the area should become
1. **A gym-first logger on phones:** 44 px fields, delete behind a gesture with undo, a sticky bar with Finish
   (and later a tick + rest timer).
2. **Honest numbers:** one value per fact (sets, distance, volume only from real sets).
3. **Cardio logs that look like activities:** a map preview and pace/elevation/HR tiles on the log itself.
4. **An inbox that confirms and only suggests real overlaps:** toast with undo, a time-range match, two-line rows.
5. **Desktop that opens on content:** the newest log and template preselected, routes in the URL.

## Not covered here
- Zero-data account, slow/failed requests (route mocks), 320 px and 1024 px: checked only by the sweep in the
  earlier audit; nothing new seen.
- A draft and an unsynced log are client-side only. The draft was created live (Push); the outbox was not driven
  offline.
