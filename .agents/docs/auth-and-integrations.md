# Access tokens, webhooks, email and scheduled jobs

Read this when you touch auth, provider callbacks, emails or background jobs. Part of AGENTS.md, split out to keep it short.

## Signing up **(tested: `NewAccountApiTests`, `RegisterUserTests`, `RegistrationApiTests`, `signup.spec.ts`)**
- Whoever runs Bloom closes sign-up with `App__RegistrationOpen=false` (open by default). `RegisterUser` refuses (403) before it looks
  at the email; `GET /users/register` tells the login, sign-up and landing pages, which leave the link out.
- An account is an email and a password (`POST /users/register`), nothing else. `/welcome` then asks what to track (it switches
  modules), how many days a week, and offers to connect an app; every question can be skipped.
- Username, weight, height and date of birth can be missing, and training days can be 0 (no goal). Never assume them: work
  without, or ask where it's needed (`MissingDetails`, `JoinCard`). Every page has to open for an account with nothing in it.
- Being on the leaderboard is opt-in and needs a username.
- The dashboard leaves out cards with nothing in them (`dashboard/filled.ts`) and shows one next step instead (`FirstStep`).

## Personal access tokens **(tested: `AccessTokenTests`, `AccessTokenAuthTests`)**
- `Authorization: Bearer bloom_pat_…` signs a request in as the token's owner (`Infrastructure/Auth/AccessTokenAuthentication.cs`);
  anything else goes to the cookie/JWT session. Only a SHA-256 of the secret is stored.
- `RequireAuthorization()` also checks a token's scope: GET/HEAD need `read`, other methods `write`. An endpoint for
  something narrower says so with `.RequireScope("ingest:write")`. Account-critical endpoints (managing tokens,
  password, deleting the account) are `.SessionOnly()`: no token may call them, whatever its scopes.


## MCP server **(tested: `McpFoodTests`, `McpFoodToolsTests`, `McpMealToolsTests`, `McpMacroToolsTests`, `McpHeartToolsTests`, `McpRouteToolsTests`, `McpInsightToolsTests`, `McpSetupToolsTests`, `McpFindCompareToolsTests`, `FindAndCompareWorkoutsTests`, `McpReadToolsTests`, `McpWriteToolsTests`, `McpTodayAndPromptsTests`, `McpAppsTests`, `McpAppAreasTests`, `AdapterTests.Mcp_tools_only_call_use_cases`)**
- `POST /api/mcp` (`Infrastructure/Mcp`, official C# SDK, stateful sessions), with a personal access token only. Tools are driving
  adapters: they call use cases, never repositories or queries. Reading needs `read`; any tool not marked
  `ReadOnly` is refused without `write` (the call filter, so a new tool can't forget).
- "Now" and "today" in a tool or resource come from `McpClock`, the clock of the person's `User.TimeZone`, never from
  `DateTime.UtcNow` or `TimeProvider`: after midnight UTC is still on the day before (tested: `McpLocalDayTests`).
- Reads: workouts, exercise history, records, exercise search (`WorkoutTools`), body log, health data, weekly summary
  (`HealthTools`), food (`FoodTools`).
- Writes: `log_workout`, `log_sets` (onto a workout, today's by default), `undo_last_set`, `log_body_weight`, `add_workout_note`
  (`WriteTools`), `log_food` (#132). An unclear name logs nothing and returns candidates. `log_sets` keeps the order sets were
  done (`LoggedWorkout.NextSlot`/`AddSets`): onto the last exercise when it's the same, else a new exercise at the end, so
  bench, squat, bench is three exercises and `undo_last_set` (last set of the last exercise) always takes the newest set **(tested)**.
- Coach reads (`CoachTools`, #287): goals, training load, insights, year in review, lift and race predictions, templates, programs;
  each follows its module (Goals, Training science, Insights, Predictions, Programs). `log_water` follows Nutrition.
- Changes by name (`ManageTools`, #287/#288): `edit_workout`, `finish_workout`, `check_in`, `suggest_weight`, goals (create/extend/archive),
  templates and programs (`save_template`, `save_program`, `start_program`, `move_program_workout`); `save_program` takes a `weekPlan` (RIR, reps/sets delta, deload per week, like the editor) and, given an id, changes only what is passed, `update_food_entry`, `update_food`,
  `update_custom_exercise`, `get_period_summary`. Names that are unclear change nothing and return the candidates; each follows its module.
- The app areas MCP reached last (`McpAppAreasTests`): the activity inbox (`InboxTools`: list, accept, merge, dismiss, reopen,
  `set_inbox_rules`), connected apps (`SourceTools`: `get_sources`, `sync_sources`, one app now or all that are due), reads the pages
  show (`TrendTools`: critical speed, sleep timing, weight noise, volume per exercise, food days and export, recent foods, nutrient keys)
  and the profile (`ProfileTools`: `update_profile` changes only what is passed and never the email, technique notes, leaderboard
  visibility, `rate_workout`, `mark_goal_seen`). Route heart-rate gap fill stays out: it's a judgement on a recording, made on the route.
- A use case's error (not found, conflict, invalid) comes back as a failed result with the app's words; the call filter returns it
  instead of throwing, because an `McpException` thrown after the tool ran reaches the client as the SDK's generic error **(tested)**.
- Food by talking (`FoodTools`, #289, tested: `McpFoodToolsTests`), all Nutrition-gated: `describe_meal` (`ParseMealText`, logs nothing; also needs
  Preferences → Food → Describe a meal, else empty), `copy_food` (`CopyFoodEntries`: a day, or one meal picked by time window or entry ids),
  `complete_plate` / `suggest_meal` (`CompletePlate`, `GetNextMeal`, `SuggestNextMeal`, `GetUsualMeals`, `GetFoodsGoingWith`; follow Food suggestions),
  `close_food_day` (`SetFoodDayStatus`, marks the expenditure stale), `get_nutrients`, `search_food_database` (read, name or barcode) and
  `save_database_food` (write; saves a found product so `log_food` can use its foodId). Describing and searching never log or save.
- Meals and recipes by talking (`MealTools`, #290, tested: `McpMealToolsTests`, `MealsByTalkingTests`, `MealTuningTests`), all Nutrition-gated, through
  the food page's own saved-meal and recipe use cases: `save_recipe` / `save_meal` (`SaveRecipe`, `SaveMeal`; ingredients by foodId or name, resolved
  like `log_food` (`FoodNames`), grams or a portion of the food, else last time's amount; an unclear name or amount saves nothing and returns the
  candidates; with an id they replace what an existing one holds), `scale_meal` (`ScaleMeal`: a factor, or a recipe's servings so a serving stays
  the same), `swap_ingredient` (`SwapIngredient`: the new food at the same kcal, then the ingredient richest in the kept macro makes up the
  difference; says what changed and the kcal/macro difference), `fit_meal` (`FitMeal`, read: amounts of the user's foods for given macros or
  what is left of the day, saves nothing; also follows Feedback → Meal ideas) and `log_meal` (`LogMealOnDays`: a saved meal or recipe on the
  days asked). The maths is pure in `MealTuning` (bounded least squares for the fit, the swap rule). No meal plan is stored: a 'plan' is
  `log_meal` on days, a shopping list stays in the chat. Changing a meal or recipe never touches entries already logged.
- Macros by talking (`MacroTools`, #291, tested: `McpMacroToolsTests`), through the macro page's use cases, no new logic: `get_check_in` (read; the waiting
  check-in's proposal next to the current targets, with `why`: expenditure, weight trend, goal rate, limit or floor), `run_check_in`, `answer_check_in`
  (accept, optionally with own figures, or skip; says the targets before and after), `get_energy_balance` and `get_expenditure` (read),
  `set_nutrition_goal` (`kgPerWeek` is turned into % of the trend weight; then this week's check-in is worked out and **accepted, so the targets change**
  from today on and the answer lists what changed; `applyTargets: false` only shows the proposal; with the check-in off or already answered this week the
  targets stay), `set_nutrition_targets` and `set_nutrient_targets` (replaces the user's own nutrient targets). Gates: the check-in tools follow
  Feedback → Weekly check-in, `get_energy_balance` Energy balance, `get_expenditure` Expenditure estimate; the setters follow Nutrition. All take an
  optional local `today`/`from`.
- Heart and sleep (`HeartTools`, #292, tested: `McpHeartToolsTests`, `GetWorkoutSetHeartRateTests`), Health data-gated: `get_sleep_night` (stages joined,
  minutes after falling asleep), `get_heart_rate_day` (per five minutes), `get_workout_heart_rate` (curve per five minutes plus, per set, the peak and the
  average of the 40 s around it; a set's peak is the confirmed one, else Bloom's guess, `GetWorkoutSetHeartRate`, the logbook's peak rules ported;
  the per-set part is left out with Feedback → Heart rate per set off), `confirm_set_heart_rate_peaks` (write; saves the guess or the given peaks; also
  follows Heart rate per set), `get_vo2_max` (also Feedback → VO2 max estimate), `get_heart_rate_zones`, `set_heart_rate_zones` and
  `reset_heart_rate_zones` (write). No raw samples ever.
- Best efforts and splits (`RouteTools`, #293, tested: `McpRouteToolsTests`, `RouteSplitsTests`), Cardio & routes-gated: `get_best_efforts` (`GetBestEfforts`, one record
  per distance/duration: time, when, workout, times improved; optional sport), `get_activity_best_efforts` (`GetRouteBestEfforts`, one run's efforts with PR
  flags) and `get_splits` (`GetRouteSplits`, new: per km pace, average heart rate and climb from the streams, the activity table's maths in `RouteSplits`).
  Never polylines or points.
- Series, a workout's insight and rating insights (`InsightTools`, #294, tested: `McpInsightToolsTests`), gated by Training science and Feedback → Insights:
  `get_series` (kind lift / muscle / training / cardio through the Insights pages' `GetLiftSeries`, `GetMuscleSeries`, `GetTrainingSeries`, `GetCardioSeries`; the last
  year by default; per day or session up to 90 days, weekly up to ~2 years, monthly beyond, a lift's sessions rolled up per week; an unclear lift, activity or
  body area returns the candidates; cardio also needs Cardio), `get_workout_insight` (`GetWorkoutInsight`, what the session page shows), `list_insights`
  (`GetAssociations` without the days behind each) and `rate_insight` (write; `SaveInsightFeedback`: `down` is the app's thumbs-down `useful = false`, `up`,
  `none` takes it back; `dismiss` also hides it, needs the insight to be shown right now, leaving it out shows it again).
- Gear, shared templates, imports, the leaderboard and settings (`SetupTools`, #295, tested: `McpSetupToolsTests`), all through existing use cases: `get_gear`, `update_gear`
  (add / retire / rename / icon; a name can be part of the item's; unclear or several matches change nothing and return the gear; retiring takes it off the list only, the workouts
  keep the name so its history stays; rename goes through `RenameUserGear`), `import_template` (the shared file's JSON text, `ImportSharedTemplate`, `preview` saves nothing),
  `list_imports` and `undo_import` (in `DeleteTools`: two calls through `Deletions`), `get_leaderboard` (Leaderboard-gated; usernames and totals only), `get_settings` and
  `change_setting` (write; `UpdateUserPreferences`, one setting by its camelCase `PreferenceChanges` name or `showOnLeaderboard`; scalar settings and `foodCountries` (comma-separated), the lists on the dashboard stay in the app;
  answers old → new; an unknown name changes nothing and returns near names). Passwords, tokens and connected sources are not settings and stay in the app **(tested)**.
- Find and compare (`WorkoutTools`, #296, tested: `McpFindCompareToolsTests`, `FindAndCompareWorkoutsTests`), ungated reads of the user's own log: `find_workout`
  (`FindWorkoutByDescription`: words of the name, note or exercise names, an exercise by name, a weight, a distance within a tenth, dates; every given thing must fit;
  with a weight the earliest workout comes first, else the newest; nothing fitting says so and lists the nearest by how much of it fits; an unclear exercise returns
  the candidates and searches nothing) and `compare` (two workouts, `CompareWorkouts`: per exercise sets, top set, e1RM and volume side by side with the change; or two periods,
  `ComparePeriods` on `GetPeriodSummary`: figures side by side with the change and percentage; one pair or the other).
- Deletes (`DeleteTools`, #288): workouts, weigh-ins, food entries, own foods, saved meals, goals, templates, programs and own exercises; two calls. Without `confirm` nothing goes and the answer shows what would, with a code
  (`Deletions`: signed for this user and item, ten minutes, nothing stored); with the code it deletes. A client that supports elicitation gets a real yes/no
  dialog from the first call instead and deletes in one call; that is why the server keeps sessions for clients on a protocol that has them (`HttpServerSessionMode.StatefulForInitializeClients`; 2026-07-28 and later are served statelessly and get the two calls, **tested**),
  in memory, so one instance or session affinity; a restart or deploy drops open sessions and clients reconnect). Tests talk to
  it with the initialize handshake (`McpTestClient`).
- Errors: the call filter uses `BloomExceptionHandler.Classify`, the table the web API answers with, so the assistant hears
  the app's words; a 404 (not found or not yours) is "Nothing of yours has that id." Add a new exception there, not in `BloomMcp`.
- `get_up_next` (`GetUpNext`, the dashboard card's answer, #301) and `plan_week` (`PlanWeek`) follow Training science. `plan_week` spreads
  the sessions still needed for the weekly goal (`User.ActiveDays`, Monday to Sunday) over the days left: each on the earliest day a template's
  muscles are rested by (noon UTC, or now for today), picked like Up next with the planned sessions counted as trained; low readiness
  (`GetSessionReadiness`) puts the first one a day later when the week leaves room; an unreachable goal is said plainly. Without a goal
  (Goals off or `ActiveDays` 0) only the next session **(tested: `PlanWeekTests`)**.
- `get_readiness` follows Training science (like the readiness card); `what_if` (`ProjectWeight`, #303/#304) follows Nutrition and says when it used the formula.
- A tool of a module that can be off goes in `BloomMcp.Gated`: hidden and refused. Figures inside a summary follow the
  module and "hide sensitive numbers" settings like the review page does.
- Answers are compact (summaries first, `get_workout` for the sets) and never carry GPS tracks.
- `bloom://today` (`TodayResource`) is one resource of what the user stands on today, Up next included; parts of an off module are null. Four prompts
  (`CoachPrompts`) only name the tools to use; the meal prompt follows Nutrition.
- MCP Apps widgets (`McpApps`, #308, tested: `McpAppsTests`; spec: ext-apps 2026-01-26): `ui://bloom/set-logger` (`log_sets`), `ui://bloom/readiness`
  (`get_readiness`) and `ui://bloom/week` (`get_weekly_summary`), mime `text/html;profile=mcp-app`. A tool links its widget with
  `[McpMeta("ui", ...)]` (`_meta.ui.resourceUri`) plus the legacy flat `ui/resourceUri` key; the call filter copies `_meta.ui` onto the result.
  The content stays the same JSON text, so clients without MCP Apps see no change. Pages are the files in `Mcp/Apps` (embedded), with
  `widget.css` (Bloom's colours, light/dark by `prefers-color-scheme` or the host's theme) and `bridge.js` (the postMessage JSON-RPC:
  `ui/initialize`, tool result, `tools/call`, size changes) put inline when served: no network, no external scripts or fonts. Widgets only
  call tools through the host (the set logger: `get_workout`, `log_sets`; a read-only token gets the call filter's "can only read"), never the API.
  A widget of a gated tool is gated too (`GatedResources`: not listed, reading it says why). English only.
- How to connect a client is on the in-app API reference (`/docs/api`, "AI assistants").

## Signing in and resetting a password **(tested: `PasswordResetTests`, `PasswordResetApiTests`, `e2e/password-reset.spec.ts`)**
- A reset link's secret sits in the URL's fragment, so it reaches no server log; only its hash is stored
  (`PasswordReset`, one per user, an hour, used once). Never log it. It is void once the password changed some other way.
- Asking for a link must not tell whether an address has an account: the request only puts it in `IPasswordResetInbox`, and
  the lookup and the email happen afterwards. Without SMTP or `App__BaseUrl` there's no email, and whoever runs Bloom makes a link with
  `reset-password <email>` (`AuthModule`).
- Two limits: per client address (`AuthRateLimit`, every anonymous endpoint that takes a secret needs it) and wrong
  passwords or reset emails per account (`IAttemptLimit`). Both answer 429 with `Retry-After`.
- The client's address comes from `TrustedProxies` (tested: `TrustedProxiesTests`): only this machine, Docker's networks and what the
  `TrustedProxies` setting names are believed, not the home network, or any device there could make one up.
- Another site may only call the API with a session when it is in `AllowedOrigins`; localhost only in Development
  (`CrossOrigin`, tested: `CrossOriginTests`).

## Webhooks (third-party callbacks) **(tested: `WebhookTests`)**
- Provider callbacks live under `/webhooks/<provider>` (never `/api`): that prefix is the only thing the deployment
  exposes to the internet (README, "Public webhooks"). They are anonymous, so the group is rate limited and kept out of
  OpenAPI; verify tokens/subscription ids in the adapter/use case, and re-fetch from the provider instead of trusting payloads.
- Answer within the provider's deadline and hand work to a background inbox (see `StravaEventInbox`, which also checks the subscription id before calling a use case); a provider
  adapter builds its callback URL from `WebhookOptions.PublicBaseUrl`. Name such ports `*Inbox`, not `*Queue` (CA1711).


## Email and scheduled jobs **(tested: `LayerDependencyTests`, `AdapterTests`, `ScheduledJobHostTests`)**
- Anything that mails goes through `IEmailSender` (port); the MailKit adapter is `Infrastructure/Emailing`. MailKit/MimeKit
  never appear in Domain or Application. Not configured = log a warning and skip (`Send` returns false), never fail the
  request; only a deliberate "send a test" action reports `EmailNotConfiguredException` (409).
- Build messages with `EmailTemplate` (HTML + text, `{{placeholders}}`, values HTML-encoded in the HTML body).
- Work on a schedule is an `IScheduledJob` (port, implemented in Application next to its use case) registered **scoped** in
  the composition root; `ScheduledJobHost` runs it in its own scope when `NextRunAfter` has passed. Due times are in
  memory, so a job makes its own work idempotent. Every job has its own scope, so its own database context. A job that goes
  over several people calls `IUnitOfWork.Discard()` and reloads per person, or one failed save fails everybody after it
  (tested: `AutoSyncIsolationTests`). Jobs must also honour the feature toggle (off = no background work).
- Feature folders named `Email` clash with the `Email` value object, so the namespaces are `Emailing`.

- Reconnect email (`ReconnectEmails`, tested: `ReconnectEmailsTests`): the two auto-sync jobs call it when a source refuses
  access (opt-in: Connection problems). Once per breakage (`ReconnectEmailSentAt`, cleared by the next successful sync). A
  source's `TryRefreshToken` returns null only for a refusal; outages throw. Its language is `User.Language`, sent as
  `Accept-Language` when settings change.
- Recap emails (`SendRecapEmails`, tested: `SendRecapEmailsTests`): due at 07:00 in `User.TimeZone`, which the app sends
  as `X-Time-Zone` when settings change. Each period is marked in `RecapDelivery`, so it goes out once. Their unsubscribe
  link is a signed token (`IUnsubscribeTokens`, data protection keys) posted to an endpoint kept out of OpenAPI.


## Activity sources (Strava, Garmin, ...)
Apps that record activities share one port, `IActivitySource` (`Contracts/Ports`), and one set of use cases in
`Application/ActivitySources` (connect, status, sync, history import, webhook events, `AutoSyncActivities`). The core
never names a vendor: a connector is an adapter in `Infrastructure/<Source>` that maps its own sport types to catalog
exercise names, registered in its Main module as `IActivitySource`; its endpoints pass its `Name` to the use cases.
Connections are `ActivitySourceConnection` (one per person per source, tokens encrypted at rest); imported workouts get
the external id `<source>:<activity id>`. Each external id is unique per user (index), and `ActivityImporter` runs
one import per person and source at a time, so overlapping syncs never save an activity twice. `AutoSyncActivities` polls every connection every 15 minutes (6 hours while the
source pushes webhooks: an app-wide subscription, `PushesActivities`, or the person's own, `SubscriptionId`), skipping people with Cardio & routes off.
Every adapter asks for three days before the cursor (`OverlapDays`), for an activity uploaded after a newer one. So a deleted import is
remembered as a dismissed inbox activity (`DeletedActivities`), or the next sync would bring it back.
A webhook event is a hint, never proof: a delete counts only once the source no longer has the activity, a deauthorisation only once the
token no longer works (tested: `HandleActivityEventTests`). Reconnecting with another account starts its sync over
(`ActivitySourceConnection.Reconnect`).
Health data follows the same rules: `AutoSyncHealthSources` (an `IScheduledJob`, every 15 minutes) catches up each connection
that `HealthSync.Due` says is due (5 minutes, 6 hours while subscribed; a never-synced one only after its queued backfill had
an hour) and subscribes connections made before webhooks were on. The app calls `POST /api/sources/sync`
(`SyncConnectedSources`) on open, on coming back to the front and on reconnecting (at most every 5 minutes): every connected
source, same throttles, failures per source swallowed, refused access named in `reconnect`. It drops cached pages only when
something came in. "Sync now" (`SyncHealthSource`) ignores the throttle.

**intervals.icu** (`Infrastructure/IntervalsIcu`, tested: `IntervalsIcuActivitySourceTests`) is an `IActivitySource` with polling only. Its card always shows
(with Cardio on): sign in there, which needs `IntervalsIcu:ClientId`, or `IntervalsIcu:ApiKeysEnabled` (the person's own API key, `ConnectActivitySourceWithKey`; stored as an
`api-key:` token and sent as Basic auth). Keys are on by default; an instance for several people turns them off, because its terms ask such an app to use OAuth. Its access tokens don't expire and there is no refresh token (`RefreshToken` is empty); a 401 or 403 means reconnect.
Every sync re-reads three days for late uploads. Activities it got from Strava come as empty stubs (Strava's terms) and are skipped. The OpenAPI document
doesn't say how `latlng` is shaped: `IntervalsIcuTrack` reads latitudes/longitudes in `data`/`data2` and pairs, and throws on anything else.
Its quota for a whole app is 100 requests per user a day, at least 5000: polling every 15 minutes takes 96 of them.

**Planned rides to a calendar** (#354, tested: `PlannedWorkoutPublishingTests`, `IntervalsIcuWorkoutPublisherTests`): `IPlannedWorkoutPublisher` is the port, intervals.icu the first
adapter; another device's app is a second one, on the connection of the `IActivitySource` with the same name. `PlannedWorkoutPublishing` compares the running program's
coming 14 days (`PlannedWorkoutCalendar`, same days and distances as the app's `weekSlots`) with what was sent (`PublishedWorkout`, one per planned day, with a
fingerprint) and sends only the difference, so it doesn't matter what changed the plan. The job `AutoPublishPlannedWorkouts` runs it every 5 minutes for connected people, "Sync now" at once.
Connected is the setting: Cardio and Programs have to be on too. Days that passed stay on the calendar, and disconnecting leaves what was sent.
- A refusal (`PublishProblem.AccessRefused`) stops it until the person connects again; any other failure rests an hour. Signing in asks for `CALENDAR:WRITE`, so whoever signed in before that has to reconnect; an API key can do everything.
- intervals.icu: rides only, always type `Ride` (OnelapFit shows no other). Steps are its workout text and end by time. A heart-rate zone goes as % of max by Bloom's own bounds, because its zones are others.
- OnelapFit: Indoor training → Workouts → Import training plan → Intervals.icu, then send to the device. Tried with rides made through the API: zones, % of max and pace with distance all show up there. Whether a pace target survives on the head unit isn't known.

## Adding a health data source
Follow `.agents/skills/add-health-data-source/SKILL.md`. Short version: domain model first (source-agnostic),
port in `Contracts/Ports`, adapter in `Infrastructure/<Source>`, mapping in Application, module in Main,
idempotent imports via `ExternalId`, tokens encrypted at rest (see `ActivitySourceConnectionConfiguration`).

## Activity inbox (#187, #188, #189)
Activities that should wait for a decision before becoming workouts go through `InboxActivity` (Domain/ActivitySources, source-agnostic: keyed by user, source and id at the source). `ActivityInbox` accepts one (same `ActivityWorkoutMapper`, external id `<source>:<id>`), `MergeInboxActivity` links it to a workout the person logged themselves, `DismissInboxActivity` remembers it. Google Health workouts arrive through its `IActivitySource` (the adapter maps Google's exercise types in `GoogleExerciseTypes`); the connection's exercise mode is Inbox (default), Auto (rules: minimum minutes and kinds, never over an overlapping manual workout) or Off (no request). Health data must be on; cardio kinds also need Cardio. A Google refusal never fails the sync. The route comes along (`InboxTracks`, tested: `InboxTracksTests`): accepting or linking fetches the GPS track from the source (8 s at most; linking only fills the one cardio exercise without a file, never replaces one). When the source doesn't answer, the workout is logged anyway, `InboxActivity.TrackPending` stays set and the job `AttachInboxTracks` tries again.

Every connected app is an `ActivitySourceConnection`, Google Health too (`source = "google-health"`, `GoogleHealthApiClient.SourceName`): tokens, the person's id at the source, the webhook subscription id and the inbox rules (`InboxMode`: Inbox / Auto / Off, minimum minutes, kinds) live there, so the domain has no vendor-specific connection. Every new connection, from any source, starts on "Ask me": `ActivitySourceConnection.Create` sets Inbox, 20 minutes, every kind and overlaps reviewed, so the connect use cases set no rules of their own (tested: `ConnectActivitySourceTests`). Reconnecting keeps the person's rules. Connections stored before the inbox existed keep Auto with no limits until the person changes them; `InboxMode` has no database default (Inbox is the enum's zero, so EF would let a default win on insert). Google tokens written before this were encrypted under the purpose `GoogleHealth.Tokens`; `ProtectedTokenConverter` reads them through a legacy protector and re-encrypts on the next save. Google Health also implements `IActivitySource` (`Infrastructure/GoogleHealth/GoogleHealthActivitySource`), so its workouts go through the same `ActivityImporter` as Strava's. With the person's connection as `rules` the importer logs an activity the rules take and queues the rest in the inbox; `InboxReviewOverlaps` (on for new connections) also queues one that overlaps a workout the person logged themselves. The source says which module gates it (`IsEnabledFor`: Cardio by default, Health data for Google; cardio kinds always need Cardio). The health-data sync (sleep, steps, heart rate) has its own cursor, `HealthSyncedAt`; `LastSyncedAt`/`SyncedThrough` belong to the workout sync. Every route in applies the rules: the poll, the sync on open, the history import and webhook events (`HandleActivityEvent` queues or skips a new activity by them; only an activity already logged is refreshed by `Upsert` directly). Profile → Connected apps edits them per source (`SourceInboxRules`).

**Health data sources (#190).** Steps, sleep, heart metrics and weight come through `IHealthDataSource` (`Contracts/Ports`): `Name`, `DisplayName`, `Origin` (what the stored records are marked as), OAuth (`BuildAuthUrl`, `ExchangeCode` returns a `SourceAccount`, `MissingPermissions` when a consent box was unticked), `TryRefreshToken`, the `Get…` reads and `Subscribe`/`Unsubscribe`. The use cases in `Application/HealthSources` (`ConnectHealthSource`, `SyncHealthSource`, `SyncAllHealthSources`, `HandleHealthChange`, `DisconnectHealthSource`, `GetHealthSourceStatus`, `SetSourceInboxRules`, `HealthDataImporter`, `SubstituteHeartRate`) take the source's name and look the adapter up among the registered `IHealthDataSource`s, so they know no vendor. Webhooks arrive as a vendor-neutral `HealthChange` (adapter parses its payload, `GoogleHealthWebhookController`) through `IHealthChangeInbox`. Google's adapter is `GoogleHealthApiClient` (it also reads workouts for the activity side via `IGoogleExerciseReader`). The HTTP routes stay under `/google-health` (a thin face that passes `"google-health"`), because the OAuth redirect URI is registered at Google. **Active minutes** (#394) come with the steps (`HealthData.Steps`, same Google permission, `active-minutes` daily roll-up, 14 days per request) and land in the same `DailyActivity` record; steps and minutes never wipe each other. `ActiveMinutes` is moderate + vigorous, `VigorousMinutes` the part of it, `LightMinutes` apart; Google doesn't publish where its levels start. A day without any level wasn't worn and stays empty. Each connection fetches the last 730 days once (`BackfillActiveMinutes`). Adding Garmin, Oura etc.: implement `IHealthDataSource` (+ `IActivitySource` for workouts), register both, add its routes/webhook. Still named: the stored `HealthDataSource` / `BodyMeasurementSource` / `HeartRateSource` enums have a `GoogleHealth` member, and `HealthSourceLookup` maps between them (`The_core_names_no_vendor_in_its_types` guards the type names).

## Export files (#44, #45)
A one-off file import goes through `IHealthArchive` (`Contracts/Ports`), one adapter per app
(`Infrastructure/AppleHealth`, `Infrastructure/GoogleTakeout`). An adapter returns the same shapes as
`IHealthDataSource`, so `HealthRecordStore` upserts both the same way; `ImportHealthArchive` tries each adapter until one
recognises the zip. A new file type = a new adapter and its module. Undo is `RemoveHealthArchiveData` (everything of that
origin). Apple HRV is SDNN, not RMSSD, and Takeout weight has no unit: both are left out.
