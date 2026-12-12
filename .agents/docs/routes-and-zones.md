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
  reached, plus typical resting HR) and `RefreshAutomaticZones` keeps them saved and current. `HeartRateZones == null` only
  means "not saved yet", so every reader goes through `AutomaticZones.InUse` instead of the property. Removing your own
  zones goes back to automatic.
  Zone colours live in `--zone-1..5` (`shared.css`) and `features/zones/zones.ts` (`zoneColour`, `zoneColourVar`, `zoneOf`); a test keeps them equal.

## Heart rate borrowed from Google Health **(tested: `SubstituteHeartRateTests`)**
- A route with a clock but no heart rate of its own gets one from Google Health (`SubstituteHeartRate`, run by `GoogleHealthImportService` after a heart import): only that activity's window is requested, samples are lined up with the resampled track (nearest within 20 s, at least half the track covered), stored in `Streams.Hr` and marked `ActivityRoute.HeartRateSource`. Own heart rate is never replaced; zone times are dropped so `RecalculateZoneTimes` recounts them.
- Toggle `feedback.substituteHeartRate` (default on), only with Health data and Cardio on. Off = no request; what was borrowed stays.
- `RouteStats.StartedAtUtc` (first track timestamp) exists for this; routes built before it were rebuilt by the version bump.
- Separately, `HeartRateDay` stores every raw sample per UTC day (last 14 days on connect, then kept current), summarised in `GET /api/health` as `heartRate` and shown in Insights → Recovery.
