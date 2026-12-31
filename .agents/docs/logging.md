# Logging: offline outbox, supersets and bodyweight exercises

Read this when you touch the logbook, drafts, sync, templates or exercise groups.

**No live session mode** (ticking sets, rest timer, session screen, unticked-set prompt): decided in
`docs/adr/0001-no-live-session-logging.md`. Don't build or propose it.

## Offline logging **(tested: `outboxCore.test.ts`, `offlineCache.test.ts`, `OfflineSyncApiTests`, e2e "offline logging")**
- A finished draft is saved to the **outbox** (IndexedDB, `src/offline/offlineStore.ts`, `features/logbook/outbox*.ts`) before
  any request is made, then sent. Online it syncs at once; offline it stays as "Saved on device" and is replayed when the
  connection is back (`online` event, tab visible, every 30 s, app start, and Background Sync via `public/sw-sync.js` where
  the browser has it: Chromium only). A session the server refuses for good (4xx) is marked "Couldn't sync", never dropped.
- Every create carries a **client id** (`CreateLoggedWorkoutBody.ClientId`, unique per user in `LoggedWorkouts`). The use case
  returns the existing workout for a repeated id, so a retried or doubly replayed sync never duplicates a session. Keep
  new write endpoints that the outbox may replay idempotent the same way.
- Two writes at once (two devices, a double tap, a job) never lose data **(tested: `ConcurrentWritesApiTests`)**: `LoggedWorkout`, `FoodDay` and
  `User` have a row version (`xmin`), a save over someone else's change throws `ConcurrentChangeException`, and use cases registered with
  `AddRetried` (`Main/Modules/Application`) run again on fresh data. A new use case that changes one of these: register it with `AddRetried`.
- Exercises, templates, past logs (without GPX), the user and the settings are cached on the device after each successful
  fetch (`offlineCache.withFallback`) and served when the server can't be reached, so a cold start offline still has
  placeholders. The cache is cleared on login and logout.
- Entries and drafts belong to the account that made them (`offline/owner.ts`, tested: `owner.test.ts`): only the entries of who is
  signed in are shown and sent, by the app and by the service worker. Something new kept on the device until it's saved? Give it
  `deviceOwner` or `deviceOwner.key(…)`.
- Out of scope, by design: editing templates offline; editing or deleting saved logs offline; conflicts between two devices
  (the last write wins, there is no merge). Sessions waiting to sync are read-only and can be discarded.
- The service worker only exists in production builds; the e2e suite runs on the dev server, so it covers the app logic
  (offline via `context.setOffline` and aborted API routes), not the service-worker replay.


## Supersets and circuits
- `TemplateExercise` and `LoggedExercise` carry an optional `ExerciseGroup` (letter + position,
  A1/A2). `ExerciseGroups.EnsureValid` runs in both aggregates: a group is a run of neighbouring exercises, at least two,
  positions 1..n in exercise order **(tested: `ExerciseGroupTests`)**. The frontend keeps lists valid with
  `utils/exerciseGroups.ts` (`normalizeGroups`); in the logger, Enter on a set's last cell follows the group.

## Bodyweight exercises (#157) **(tested: `BodyweightLoggingTests`, `BodyweightApiTests`, `bodyweight.test.ts`, `bodyweightExport.test.ts`, `e2e/bodyweight.spec.ts`)**
- `Exercise.BodyweightShare` (0.01-1, null for a normal exercise) is the share of body weight it moves. Its sets' weight is
  what was added (+) or assisted (−); that stays exactly as logged.
- **Total load** (`TotalLoad`) = share × body weight that day (`BodyWeightHistory`: last weigh-in up to then, else the first
  after, else the profile's) ± the logged weight. Never stored: the query adapters fill in `LoadKg` (`BodyweightLoads`).
- **Anything that calculates with weight uses the total**: `TotalKg` in C#, `totalKg(set)` in TypeScript. Only logging itself
  (the field, suggestions, export's weight column) uses the logged weight. Sets the server hasn't seen: `withLoads`.
- `loadKg` is never sent to the API. Assistance that leaves nothing to lift, and weight under 0 on a normal exercise, are
  refused (`LoggedExerciseBuilder`).

## Swapping an exercise (#158) **(tested: `swapExercise.test.ts`)**
- Drafts and the template editor only (`SwapExerciseDialog`, ranking in `exercises/similar.ts`). A done set (something
  typed) stays with the old exercise; the new one gets the plan (reps, RIR) and its own history's placeholders.
- "Also in the template" reuses the template update (`LoggedWorkout.templateId`, client-only) and needs a connection.

## Session length (#272) **(tested: `LoggedWorkoutSessionLengthTests`, `sessionLength.test.ts`)**
- A draft's start is when it was started, its end when Save was pressed; both go with the create (the outbox too). Changing
  the draft's date or time means it is back-dated, and no times are sent. Under 5 minutes or over 4 hours is ignored.
- Training load, energy burn and the year's training time use the recorded length for a session with strength sets, else
  `MinutesPerSet` per set. Editing it: `sessionMinutes` on the update (left out keeps it).

## Everyday activity (#392) **(tested: `EverydayActivityTests`, `EverydayActivityApiTests`, `LoggedWorkoutReadTests`)**
- `LoggedWorkout.Kind`: `Workout` or `Everyday` (a ride to school, a walk). Every read names the `WorkoutKinds` it wants; on the
  query side `LoggedWorkoutReads` is the only way in. `EverydayActivityApiTests` compares every page's figures with and without one.
- Everyday **counts for** energy burned, training load (`training-load.md`) and distance goals. For nothing else: no counts, streaks,
  PRs, best efforts, predictions, recaps, leaderboard, recovery, heatmap, placeholders or suggested weights.
- Inbox overlaps, import duplicates, external and client ids, get by id, compare and delete look at every kind.
- **Rules** per connection (`EverydayRule`: category + max whole minutes, one per category) are decided by
  `ActivitySourceConnection.LogsAs`, before the Auto rules, in Inbox and Auto; the importer only looks up the overlap. Over something
  already logged (or logged by the same import) the activity waits in the inbox. No rules by default; under a minute no rule applies.
- An imported log always keeps the device's recording (heart rate, kcal), whatever its kind, so load and calories are right after a
  switch. An edit at the source that lacks them doesn't erase them.
- **Suggested rule** (`GetEverydaySuggestion`, `ActivitySourceConnection.SuggestEveryday`): three activities of one source and category
  made everyday by hand, in the inbox or later on the log, and nothing decided about that pair (`EverydayAnswered`: a yes, a no, or a
  rule it ever had; that's why every other everyday log is one tagged by hand). The category comes from the inbox row, else from the
  exercise (`IActivitySource.CategoryOf`; null = not counted). A sport the source doesn't know is imported as its fallback exercise and
  so counts as that one. Disconnecting forgets the answers, so after reconnecting what an old rule logged counts too.
- The logbook hides everyday activity behind its filter; `loggingAids.everydayInLogbook` (default off) opens it shown.
- Module off (`modules.everydayActivity`): no rule runs and nothing is suggested; existing tags keep their meaning.

## The exercise page (`/insights/exercises`, #393)
- One page for how much (volume, sets, distance, time, count), how strong (PR, est. 1RM) and how fast (pace). It took the place of PRs,
  Volume and Cardio; `insights/oldLinks.ts` sends their addresses on.
- The bar holds five exercises: the ones looked up last on this device, then the ones done most in the last 90 days. Tapping one never
  reorders it. All strength and All cardio are on top of the search list, never between the exercises.
- How much counts training and everyday activity (`GetExerciseSeries`, apart and together); PR and est. 1RM only ever count training (`GetLiftSeries`).
