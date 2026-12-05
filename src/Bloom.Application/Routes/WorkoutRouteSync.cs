using System.Security.Cryptography;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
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
/// setting and exercise names it looked up, so a bulk import asks once per user and exercise.
/// </summary>
public sealed class WorkoutRouteSync(TimeProvider time, ILogger<WorkoutRouteSync> logger)
{
    private readonly Dictionary<UserId, bool> _moduleOn = [];
    private readonly Dictionary<ExerciseId, string?> _sportNames = [];

    public async Task Sync(IUnitOfWork uow, LoggedWorkout workout, CancellationToken ct = default)
    {
        var routes = uow.Repo<IActivityRouteRepository>();
        var exercise = workout.LoggedExercises.OrderBy(e => e.Order).FirstOrDefault(e => !string.IsNullOrEmpty(e.GpxData));
        var existing = await routes.ByWorkout(workout.Id, ct);

        if (exercise is null || !await ModuleOn(uow, workout.UserId, ct))
        {
            if (existing.HasValue) await routes.Remove(existing.Value);
            return;
        }

        var file = exercise.GpxData!;
        var hash = Hash(file);
        var sport = await SportName(uow, exercise.ExerciseId, ct) ?? workout.Name;

        if (existing.HasValue)
        {
            var route = existing.Value;
            if (route.IsUpToDate(hash))
            {
                route.Describe(sport, workout.LoggedAt);
                await routes.Save(route);
                return;
            }

            Apply(route, file, hash, sport, workout);
            await routes.Save(route);
            return;
        }

        var created = Build(workout, file, hash, sport);
        await routes.Save(created);
    }

    private ActivityRoute Build(LoggedWorkout workout, string file, string hash, string sport)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var outcome = Process(file, workout.Id.Value);
        return outcome.Analysis is { } a
            ? ActivityRoute.CreateProcessed(workout.UserId, workout.Id, sport, workout.LoggedAt, hash, now, a.Stats, a.Polyline, a.Streams)
            : ActivityRoute.CreateUnprocessable(workout.UserId, workout.Id, sport, workout.LoggedAt, hash, now, outcome.Failure!);
    }

    private void Apply(ActivityRoute route, string file, string hash, string sport, LoggedWorkout workout)
    {
        var now = time.GetUtcNow().UtcDateTime;
        route.Describe(sport, workout.LoggedAt);
        var outcome = Process(file, workout.Id.Value);
        if (outcome.Analysis is { } a) route.MarkProcessed(hash, now, a.Stats, a.Polyline, a.Streams);
        else route.MarkUnprocessable(hash, now, outcome.Failure!);
    }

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

    public async Task<bool> ModuleOn(IUnitOfWork uow, UserId userId, CancellationToken ct)
    {
        if (_moduleOn.TryGetValue(userId, out var on)) return on;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        // Unknown user (deleted mid-run): nothing to build for.
        on = user.HasValue && user.Value.Preferences.CardioModule;
        _moduleOn[userId] = on;
        return on;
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
