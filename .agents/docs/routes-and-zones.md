# Routes and heart-rate zones

Read this when you touch GPX/TCX/FIT processing, the activity page, the route explorer, zones or best efforts.

## Routes (GPX/TCX processed on the server) **(tested: `RouteAnalyzerTests`, `WorkoutRoutesTests`, `RouteTests`)**
- A workout's GPX/TCX stays on `LoggedExercise.GpxData` (the original, for download). What Bloom derives from it lives in
  its own table, `ActivityRoute` (**one per exercise with a file**, addressed by its workout id plus `?exercise=<order>`;
  left out = the workout's first route; the activity page is `/activities/{id}?exercise=N`): summary stats, resampled
  streams (jsonb, columnar, at most 1000 samples, same index = same moment) and a Douglas-Peucker polyline (Google encoded, at most 200 points).
- Every path that saves a workout (create, update, import, Strava) calls `WorkoutRouteSync.Sync(uow, workout)` before it
  commits, so the route is stored in the same transaction. A corrupt file never fails the save: the route is stored as
  `Unprocessable` with the reason. Same file + same `ActivityRoute.CurrentVersion` = nothing to do (idempotent).
  Change what processing stores? Bump `CurrentVersion`; `BackfillRoutes` (an `IScheduledJob`) rebuilds older routes.
- Cardio & routes module off = no processing at save time and the backfill skips the user; a stale route is dropped (it is
  derived data), the workout and its file never are.
- **Climb** (`Application/Routes/Climb.cs` = `frontend/bloom/src/utils/climb.ts`, tested on known hills in `ClimbTests`): heights averaged over
  ± 45 m, then only rises above a threshold that follows the track's own noise (3 m barometer, up to 10 m GPS). Never sum raw steps.
- **Which sport** a route counts for: the exercise's `Discipline`, else its name (`BestEffortCatalogue.SportOf`). Changing the
  discipline clears those routes' best efforts and the job works them out again.
- The distance, elevation gain and elapsed-time maths deliberately equals `frontend/bloom/src/features/logbook/gpxUtils.ts`;
  `tests/Fixtures/run-with-hr.gpx` is run through both (`RouteAnalyzerTests`, `gpxFixture.test.ts`) and must give the same numbers.
- **Distance from the track** (`loggingAids.trackDistance`, default on) **(tested: `WorkoutRoutesTests`, `RouteTests`)**: when a
  route is processed, its distance replaces the typed distance of the exercise's one cardio set (several cardio sets = intervals
  sharing a track, left alone), in the set's own unit. Done in `WorkoutRouteSync`, so every save path and the backfill apply it;
  the editor does the same when a file is attached (`prefillSetFromGpx`). Off: the typed distance is kept from then on.
- Read side: `GET /api/routes/{workoutId}/streams` and `GET /api/routes/polylines?from&to&sport`.
- **Heart-rate zones** **(tested: `ZoneTimeTests`, `HeartRateZonesTests`, `zones.test.ts`)**: `User.HeartRateZones` (value object: method,
  figures, the four upper bounds; jsonb) is set through `/api/users/me/heart-rate-zones`. Time in zone is stored per route
  (`ActivityRoute.ZoneTimes`: moving seconds per zone, scaled to add up to moving time, with the bounds' fingerprint).
  Saved at workout save time, and `RecalculateZoneTimes` (an `IScheduledJob`, module-aware) recounts every route whose
  fingerprint differs from the user's zones; `GetRouteStreams` counts on the spot when the stored one is stale, never writing.
  **Automatic is the default**: the figures come from `AutomaticHeartRate` (age estimate, raised by a peak two activities
  reached, or lowered to it after 3 sessions rated RPE 9+ that came close to it; resting HR is shown but doesn't move them) as 60/70/80/90 % of max HR, like the watches' default, and
  `RefreshAutomaticZones` keeps them saved and current. `HeartRateZones == null` only
  means "not saved yet", so every reader goes through `AutomaticZones.InUse` instead of the property. Removing your own
  zones goes back to automatic.
  Zone colours live in `--zone-1..5` (`shared.css`) and `features/zones/zones.ts` (`zoneColour`, `zoneColourVar`, `zoneOf`); a test keeps them equal.

## FIT files (#398) **(tested: `FitTrackTests`, `TrackFileTests`, `TrackFileApiTests`, `trackFile.test.ts`, `withoutGps.test.ts`)**
- **Our own reader** (`FitReader` the container, `FitTrack` what the fields mean): Garmin's SDK licence doesn't allow it in a public
  repo. Tests write their own files (`tests/Fixtures/FitFile.cs`); never commit a real recording.
- FIT is binary, so the **server** reads it: `POST /api/routes/files` (the raw file: bare, gzipped, or a zip with one) says what is in it and
  which logs it may already be, and saves nothing. GPX and TCX are still read in the browser and work offline.
- **Kept as it came**: `GpxData` holds base64(gzip(file)) for every kind; `TrackPayload` tells them apart by `.FIT` in bytes 8–11. In the
  browser a FIT file is `"FIT:" + that base64` (`isFit`), never unpacked, so saving a log again gives the same hash. Don't run `parseGpx` on it.
- **Already logged**: `PUT /api/routes/{workoutId}/file` puts the file on a log from the same time. It fills an empty distance and
  duration, never replaces a file, and the same file twice changes nothing. 409 when the log can't take it.
- **Limits**: 25 MB sent, 32 MB unpacked, 200 000 points. Damaged, not an activity, several sports, nothing recorded: refused with the reason;
  a new reason needs its line in `trackFileError`.
- Dropped: heart rate outside 30–230, power over 2500 W, speed over 60 m/s.
- **Without GPS** (a trainer, a pool): no polyline and empty `lat`/`lon`, so no map, no weather, not in the explorer. The device's own distance
  wins over the positions. **Without a distance** either: sampled on time, no speed, splits or speed efforts, and the graphs have only the time axis.
  Check `hasGps` / `hasDistance` (`activityData.ts`) before using them.

## Comparing two activities (#54) **(tested: `compare.test.ts`, `activity.spec.ts`)**
- Frontend only (`features/activity/compare.ts`, `/activities/{id}/compare`): suggestions come from the polylines, the overlay from both routes' streams. Same route = lengths within 25 %, 80 % of each track within 60 m of the other, same direction; rides only with rides.
- The charts share the current activity's distance axis. The time gap is at the same distance; the second map marker is where the other activity was at the same time since its start.
- Part of the Cardio & routes module; nothing runs in the background.

## Tracks from a recording app **(tested: `RecordedTrackTests`)**
- Every way in keeps the track (and so the strap's heart rate): automatic import, webhook, inbox accept and merge. Imported workouts carry a `WorkoutActivity` recording. The inbox side is `InboxTracks` / `AttachInboxTracks`.
- A failed stream request never removes a file, and `BackfillActivityTracks` (an `IScheduledJob`, 5 per run for Strava's rate limit) asks again. `WorkoutActivity.TrackChecked` says it was answered, so each is asked once.

## Heart rate borrowed from the watch **(tested: `SubstituteHeartRateTests`)**
- `SubstituteHeartRate` (run after every heart import) reads the heart rate Bloom already **stored** (`StoredHeartRate`, preferred source by `HealthSourcePriority`), never the source's API, for routes of any age. Samples are lined up with the resampled track (nearest within 20 s).
- **Unusable own heart rate** (`HeartRateQuality.IsUsable`: missing, readings outside 30–230 bpm such as a strap reporting 0, under half the track covered, or a spread under 5 bpm) is replaced when the watch covers at least half the track, and marked `ActivityRoute.HeartRateSource`. Usable own heart rate is never replaced; reprocessing the file brings the original back. An activity from a recording app (Strava, `RecordedTrack.IsFromRecordingApp`) keeps its readings however little of the track they cover, and its gaps are filled with either toggle on.
- **Gaps** in usable own heart rate are filled only with `feedback.fillHeartRateGaps` (default off) or the activity's own choice (`HeartRateGapFill`, set by `PUT /routes/{id}/heart-rate/gap-fill`, the switch above the activity's charts). Filled points are marked in `Streams.HrFilled` so turning it off takes exactly them out again.
- Toggle `feedback.substituteHeartRate` (default on) for replacing; both only with Health data and Cardio on. Off = nothing new stored; what was borrowed stays. Every change drops the zone times so `RecalculateZoneTimes` recounts them. A route is looked at once, again after 6 h while samples can still arrive (3 days) or while its gaps wait for the setting.
- `RouteStats.StartedAtUtc` (first track timestamp) exists for this; routes built before it were rebuilt by the version bump.
- `GetWorkoutHeartRate` (the log's heart chart and set peaks) reads the route's own heart rate first and the stored samples only without it.
- Separately, `HeartRateDay` stores every raw sample per UTC day (last 14 days on connect, then kept current), summarised in `GET /api/health` as `heartRate` and shown in Insights → Recovery.

## Weather (#94) **(tested: `OpenMeteoClientTests`, `RouteWeatherTests`, `RouteTests`)**
- `FetchRouteWeather` (an `IScheduledJob`, module-aware) asks `IWeatherProvider` for the weather in the hour each outdoor route started, after processing, never during a save. Stored once on `ActivityRoute.Weather`; a new file forgets it. A failed lookup ends the run and is retried after an hour.
- No clock in the file, or an indoor sport (`ActivityRoute.IndoorSportWords`) = nothing asked.
- **Privacy**: the Open-Meteo adapter sends coordinates rounded to 0.1° (about 10 km), never the exact start. `OpenMeteo__Enabled=false` stops every request (tests and e2e run that way).
- Shown under the activity's summary tiles with the Open-Meteo attribution (CC BY 4.0); the insight engine compares running pace with how warm it felt (topic Weather).
