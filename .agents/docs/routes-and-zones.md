# Routes and heart-rate zones

Read this when you touch GPX/TCX processing, the activity page, the route explorer, zones or best efforts.

## Routes (GPX/TCX processed on the server) **(tested: `RouteAnalyzerTests`, `WorkoutRoutesTests`, `RouteTests`)**
- A workout's GPX/TCX stays on `LoggedExercise.GpxData` (the original, for download). What Bloom derives from it lives in
  its own table, `ActivityRoute` (one per workout; a route is addressed by its **workout id**): summary stats, resampled
  streams (jsonb, columnar, at most 1000 samples, same index = same moment) and a Douglas-Peucker polyline (Google encoded, at most 200 points).
- Every path that saves a workout (create, update, import, Strava) calls `WorkoutRouteSync.Sync(uow, workout)` before it
  commits, so the route is stored in the same transaction. A corrupt file never fails the save: the route is stored as
  `Unprocessable` with the reason. Same file + same `ActivityRoute.CurrentVersion` = nothing to do (idempotent).
  Change what processing stores? Bump `CurrentVersion`; `BackfillRoutes` (an `IScheduledJob`) rebuilds older routes.
- Cardio & routes module off = no processing at save time and the backfill skips the user; a stale route is dropped (it is
  derived data), the workout and its file never are.
- The distance, elevation gain and elapsed-time maths deliberately equals `frontend/bloom/src/features/logbook/gpxUtils.ts`;
  `tests/Fixtures/run-with-hr.gpx` is run through both (`RouteAnalyzerTests`, `gpxFixture.test.ts`) and must give the same numbers.
- Read side: `GET /api/routes/{workoutId}/streams` and `GET /api/routes/polylines?from&to&sport`.
- **Heart-rate zones** **(tested: `ZoneTimeTests`, `HeartRateZonesTests`, `zones.test.ts`)**: `User.HeartRateZones` (value object: method,
  figures, the four upper bounds; jsonb) is set through `/api/users/me/heart-rate-zones`. Time in zone is stored per route
  (`ActivityRoute.ZoneTimes`: moving seconds per zone, scaled to add up to moving time, with the bounds' fingerprint).
  Saved at workout save time, and `RecalculateZoneTimes` (an `IScheduledJob`, module-aware) recounts every route whose
  fingerprint differs from the user's zones; `GetRouteStreams` counts on the spot when the stored one is stale, never writing.
  **Automatic is the default**: the figures come from `AutomaticHeartRate` (age estimate, raised by a peak two activities
  reached; resting HR is shown but doesn't move them) as 60/70/80/90 % of max HR, like the watches' default, and
  `RefreshAutomaticZones` keeps them saved and current. `HeartRateZones == null` only
  means "not saved yet", so every reader goes through `AutomaticZones.InUse` instead of the property. Removing your own
  zones goes back to automatic.
  Zone colours live in `--zone-1..5` (`shared.css`) and `features/zones/zones.ts` (`zoneColour`, `zoneColourVar`, `zoneOf`); a test keeps them equal.

## Tracks from a recording app **(tested: `RecordedTrackTests`)**
- Every way in keeps the track (and so the strap's heart rate): automatic import, webhook, inbox accept and merge. Imported workouts carry a `WorkoutActivity` recording.
- A new activity goes **onto a workout the person logged** when exactly one of the same exercise, without a file, lies around that time (`RecordedTrack.FindLogged`); several candidates wait in the inbox. `InboxReviewOverlaps` on keeps the person deciding.
- A failed stream request never removes a file, and `BackfillActivityTracks` (an `IScheduledJob`, 5 per run for Strava's rate limit) asks again. `WorkoutActivity.TrackChecked` says it was answered, so each is asked once.

## Heart rate borrowed from the watch **(tested: `SubstituteHeartRateTests`)**
- `SubstituteHeartRate` (run after every heart import) reads the heart rate Bloom already **stored** (`StoredHeartRate`, preferred source by `HealthSourcePriority`), never the source's API, for routes of any age. Samples are lined up with the resampled track (nearest within 20 s).
- **Unusable own heart rate** (`HeartRateQuality.IsUsable`: missing, readings outside 30–230 bpm such as a strap reporting 0, under half the track covered, or a spread under 5 bpm) is replaced when the watch covers at least half the track, and marked `ActivityRoute.HeartRateSource`. Usable own heart rate is never replaced; reprocessing the file brings the original back. An activity from a recording app (Strava, `RecordedTrack.IsFromRecordingApp`) keeps its readings however little of the track they cover, and its gaps are filled with either toggle on.
- **Gaps** in usable own heart rate are filled only with `feedback.fillHeartRateGaps` (default off) or the activity's own choice (`HeartRateGapFill`, set by `PUT /routes/{id}/heart-rate/gap-fill`, the switch above the activity's charts). Filled points are marked in `Streams.HrFilled` so turning it off takes exactly them out again.
- Toggle `feedback.substituteHeartRate` (default on) for replacing; both only with Health data and Cardio on. Off = nothing new stored; what was borrowed stays. Every change drops the zone times so `RecalculateZoneTimes` recounts them. A route is looked at once, again after 6 h while samples can still arrive (3 days) or while its gaps wait for the setting.
- `RouteStats.StartedAtUtc` (first track timestamp) exists for this; routes built before it were rebuilt by the version bump.
- `GetWorkoutHeartRate` (the log's heart chart and set peaks) reads the route's own heart rate first and the stored samples only without it.
- Separately, `HeartRateDay` stores every raw sample per UTC day (last 14 days on connect, then kept current), summarised in `GET /api/health` as `heartRate` and shown in Insights → Recovery.
