using System.Security.Cryptography;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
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
/// A workout has one route, built from its first exercise that carries a file. Scoped: it remembers the module
/// setting and zones and exercise names it looked up, so a bulk import asks once per user and exercise.
/// </summary>
public sealed class WorkoutRouteSync(TimeProvider time, ILogger<WorkoutRouteSync> logger)
{
    private readonly Dictionary<UserId, (bool CardioOn, HeartRateZones? Zones)> _users = [];
    private readonly Dictionary<ExerciseId, string?> _sportNames = [];

    public async Task Sync(IUnitOfWork uow, LoggedWorkout workout, CancellationToken ct = default)
    {
        var routes = uow.Repo<IActivityRouteRepository>();
        var exercise = workout.LoggedExercises.OrderBy(e => e.Order).FirstOrDefault(e => !string.IsNullOrEmpty(e.GpxData));
        var existing = await routes.ByWorkout(workout.Id, ct);

        if (exercise is null || !(await UserSettings(uow, workout.UserId)).CardioOn)
        {
            if (existing.HasValue) await routes.Remove(existing.Value);
            return;
        }

        var file = exercise.GpxData!;
        var hash = Hash(file);
        var zones = (await UserSettings(uow, workout.UserId)).Zones;
        var sport = await SportName(uow, exercise.ExerciseId, ct) ?? workout.Name;

        if (existing.HasValue)
        {
            var route = existing.Value;
            if (route.IsUpToDate(hash))
            {
                route.Describe(sport, workout.LoggedAt);
                // A workout moved to another exercise (run to ride) needs its efforts looked for again.
                if (route is { Status: RouteStatus.Processed, Streams: { } streams } && BestEffortsStale(route, sport))
                    route.SetBestEfforts(BestEffortCalculator.Calculate(sport, streams));
                await routes.Save(route);
                return;
            }

            Apply(route, file, hash, sport, workout, zones);
            await routes.Save(route);
            return;
        }

        var created = Build(workout, file, hash, sport, zones);
        await routes.Save(created);
    }

    private ActivityRoute Build(LoggedWorkout workout, string file, string hash, string sport, HeartRateZones? zones)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var outcome = Process(file, workout.Id.Value);
        if (outcome.Analysis is not { } a)
            return ActivityRoute.CreateUnprocessable(workout.UserId, workout.Id, sport, workout.LoggedAt, hash, now, outcome.Failure!);
        var route = ActivityRoute.CreateProcessed(workout.UserId, workout.Id, sport, workout.LoggedAt, hash, now, a.Stats, a.Polyline, a.Streams);
        if (zones is not null) route.SetZoneTimes(ZoneTimeCalculator.Calculate(a.Streams, a.Stats, zones));
        route.SetBestEfforts(BestEffortCalculator.Calculate(sport, a.Streams));
        return route;
    }

    private void Apply(ActivityRoute route, string file, string hash, string sport, LoggedWorkout workout, HeartRateZones? zones)
    {
        var now = time.GetUtcNow().UtcDateTime;
        route.Describe(sport, workout.LoggedAt);
        var outcome = Process(file, workout.Id.Value);
        if (outcome.Analysis is { } a)
        {
            route.MarkProcessed(hash, now, a.Stats, a.Polyline, a.Streams);
            if (zones is not null) route.SetZoneTimes(ZoneTimeCalculator.Calculate(a.Streams, a.Stats, zones));
            route.SetBestEfforts(BestEffortCalculator.Calculate(sport, a.Streams));
        }
        else route.MarkUnprocessable(hash, now, outcome.Failure!);
    }

    /// <summary>Whether the stored best efforts are missing, from an older algorithm, or were looked for in another kind of sport.</summary>
    internal static bool BestEffortsStale(ActivityRoute route, string sport) =>
        route.BestEfforts is not { } stored
        || stored.Version < BestEffortCalculator.Version
        || stored.Basis != BestEffortCatalogue.SportOf(sport).ToString();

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
    private async Task<(bool CardioOn, HeartRateZones? Zones)> UserSettings(IUnitOfWork uow, UserId userId)
    {
        if (_users.TryGetValue(userId, out var settings)) return settings;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        // Unknown user (deleted mid-run): nothing to build for.
        settings = user.HasValue ? (user.Value.Preferences.CardioModule, user.Value.HeartRateZones) : (false, null);
        _users[userId] = settings;
        return settings;
    }

    private async Task<string?> SportName(IUnitOfWork uow, ExerciseId exerciseId, CancellationToken ct)
    {
        if (_sportNames.TryGetValue(exerciseId, out var cached)) return cached;
        var exercise = await uow.Repo<IExerciseRepository>().ById(exerciseId);
        var name = exercise.HasValue ? exercise.Value.Name.Value : null;
        _sportNames[exerciseId] = name;
        return name;
    }

    public static string Hash(string file) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(file)));
}
