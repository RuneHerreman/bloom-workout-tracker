using System.Security.Cryptography;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Routes;

/// <summary>
/// Keeps a workout's <see cref="ActivityRoute"/> in step with its GPX/TCX file. Every path that saves a workout
/// (logging, import, Strava sync) calls <see cref="Sync"/> before it commits, so the route is stored in the same
/// transaction; the backfill job calls it for workouts saved before routes existed.
/// <list type="bullet">
/// <item>Idempotent: a route built from the same file by the current version is left alone.</item>
/// <item>A file that can't be read never fails the save: the route is stored as unprocessable, with the reason.</item>
/// <item>Cardio &amp; routes module off: nothing is processed (and a stale route is dropped, it is derived data and the
/// backfill rebuilds it when the module is switched on); the workout and its file are untouched.</item>
/// </list>
/// Each exercise that carries a file has its own route (an analysis per track). Scoped: it remembers the module
/// setting and zones and exercise names it looked up, so a bulk import asks once per user and exercise.
/// </summary>
public sealed class WorkoutRouteSync(TimeProvider time, ILogger<WorkoutRouteSync> logger)
{
    private readonly Dictionary<UserId, (bool CardioOn, HeartRateZones? Zones, bool TrackDistance)> _users = [];
    private readonly Dictionary<ExerciseId, (string Name, CardioDiscipline? Discipline)?> _sports = [];

    public async Task Sync(IUnitOfWork uow, LoggedWorkout workout, CancellationToken ct = default)
    {
        var routes = uow.Repo<IActivityRouteRepository>();
        var existing = await routes.AllOfWorkout(workout.Id, ct);
        var withFile = (await UserSettings(uow, workout.UserId)).CardioOn
            ? workout.LoggedExercises.Where(e => !string.IsNullOrEmpty(e.GpxData)).OrderBy(e => e.Order).ToList()
            : [];

        // A route whose exercise lost its file (or moved, or the module is off) is derived data: drop it.
        foreach (var stale in existing.Where(r => withFile.All(e => e.Order != r.ExerciseOrder)))
            await routes.Remove(stale);

        foreach (var exercise in withFile)
        {
            var route = await SyncExercise(uow, routes, workout, exercise, existing.FirstOrDefault(r => r.ExerciseOrder == exercise.Order), ct);
            // The track measured the distance: it replaces the typed one (logging aid, on by default).
            if ((await UserSettings(uow, workout.UserId)).TrackDistance && route is { Status: RouteStatus.Processed, Stats.DistanceM: > 0 } r)
                workout.TakeTrackDistance(exercise.Order, (decimal)r.Stats!.DistanceM / 1000m);
        }
    }

    private async Task<ActivityRoute> SyncExercise(IUnitOfWork uow, IActivityRouteRepository routes, LoggedWorkout workout, LoggedExercise exercise,
        ActivityRoute? route, CancellationToken ct)
    {
        var file = exercise.GpxData!;
        var hash = Hash(file);
        var zones = (await UserSettings(uow, workout.UserId)).Zones;
        var known = await SportOf(uow, exercise.ExerciseId);
        var sport = known?.Name ?? workout.Name;
        var kind = BestEffortCatalogue.SportOf(sport, known?.Discipline);

        if (route is not null)
        {
            if (route.IsUpToDate(hash))
            {
                route.Describe(sport, workout.LoggedAt);
                // A workout moved to another exercise (run to ride) needs its efforts looked for again.
                if (route is { Status: RouteStatus.Processed, Streams: { } streams } && BestEffortsStale(route, kind))
                    route.SetBestEfforts(BestEffortCalculator.Calculate(kind, streams));
                await routes.Save(route);
                return route;
            }

            Apply(route, file, hash, sport, kind, workout, zones);
            await routes.Save(route);
            return route;
        }

        var built = Build(workout, exercise.Order, file, hash, sport, kind, zones);
        await routes.Save(built);
        return built;
    }

    private ActivityRoute Build(LoggedWorkout workout, int exerciseOrder, string file, string hash, string sport, EffortSport kind, HeartRateZones? zones)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var outcome = Process(file, workout.Id.Value);
        if (outcome.Analysis is not { } a)
            return ActivityRoute.CreateUnprocessable(workout.UserId, workout.Id, sport, workout.LoggedAt, hash, now, outcome.Failure!, exerciseOrder);
        var route = ActivityRoute.CreateProcessed(workout.UserId, workout.Id, sport, workout.LoggedAt, hash, now, a.Stats, a.Polyline, a.Streams, exerciseOrder);
        if (zones is not null) route.SetZoneTimes(ZoneTimeCalculator.Calculate(a.Streams, a.Stats, zones));
        route.SetBestEfforts(BestEffortCalculator.Calculate(kind, a.Streams));
        return route;
    }

    private void Apply(ActivityRoute route, string file, string hash, string sport, EffortSport kind, LoggedWorkout workout, HeartRateZones? zones)
    {
        var now = time.GetUtcNow().UtcDateTime;
        route.Describe(sport, workout.LoggedAt);
        var outcome = Process(file, workout.Id.Value);
        if (outcome.Analysis is { } a)
        {
            route.MarkProcessed(hash, now, a.Stats, a.Polyline, a.Streams);
            if (zones is not null) route.SetZoneTimes(ZoneTimeCalculator.Calculate(a.Streams, a.Stats, zones));
            route.SetBestEfforts(BestEffortCalculator.Calculate(kind, a.Streams));
        }
        else route.MarkUnprocessable(hash, now, outcome.Failure!);
    }

    /// <summary>Whether the stored best efforts are missing, from an older algorithm, or were looked for in another kind of sport.</summary>
    internal static bool BestEffortsStale(ActivityRoute route, EffortSport kind) =>
        route.BestEfforts is not { } stored
        || stored.Version < BestEffortCalculator.Version
        || stored.Basis != kind.ToString();

    /// <summary>Parses and analyses a stored file; never throws for a bad file.</summary>
    public (RouteAnalysis? Analysis, string? Failure) Process(string storedFile, Guid workoutId)
    {
        try
        {
            var points = TrackParser.Parse(TrackPayload.ToXml(storedFile));
            return (RouteAnalyzer.Analyze(points), null);
        }
        catch (InvalidTrackException ex)
        {
            logger.LogWarning("Route of workout {WorkoutId} can't be processed: {Reason}", workoutId, ex.Message);
            return (null, ex.Message);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Route of workout {WorkoutId} failed unexpectedly", workoutId);
            return (null, "The file couldn't be processed.");
        }
    }

    /// <summary>Whether the user has Cardio &amp; routes on, and their heart-rate zones; asked once per user.</summary>
    private async Task<(bool CardioOn, HeartRateZones? Zones, bool TrackDistance)> UserSettings(IUnitOfWork uow, UserId userId)
    {
        if (_users.TryGetValue(userId, out var settings)) return settings;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        // Unknown user (deleted mid-run): nothing to build for.
        settings = user.HasValue
            ? (user.Value.Preferences.CardioModule, user.Value.HeartRateZones, user.Value.Preferences.TrackDistance)
            : (false, null, false);
        _users[userId] = settings;
        return settings;
    }

    private async Task<(string Name, CardioDiscipline? Discipline)?> SportOf(IUnitOfWork uow, ExerciseId exerciseId)
    {
        if (_sports.TryGetValue(exerciseId, out var cached)) return cached;
        var exercise = await uow.Repo<IExerciseRepository>().ById(exerciseId);
        (string, CardioDiscipline?)? sport = exercise.HasValue ? (exercise.Value.Name.Value, exercise.Value.Discipline) : null;
        _sports[exerciseId] = sport;
        return sport;
    }

    public static string Hash(string file) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(file)));
}
