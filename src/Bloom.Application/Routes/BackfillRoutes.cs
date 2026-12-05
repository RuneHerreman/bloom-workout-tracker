using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Routes;

/// <summary>
/// Gives every workout that has a GPX/TCX file but no (current) route its derived data: stats, streams and polyline.
/// It covers workouts saved before routes existed, routes whose processing version is older than
/// <see cref="ActivityRoute.CurrentVersion"/>, and workouts of a user who switched the Cardio &amp; routes module on later.
/// <list type="bullet">
/// <item>Re-runnable: it only picks workouts that still lack a current route, and a failure is stored as an unprocessable
/// route, so nothing is parsed twice and a corrupt file isn't retried every run.</item>
/// <item>Honours the module: users with Cardio &amp; routes off are skipped entirely (no background work for them).</item>
/// <item>Bounded: at most <see cref="MaxPerRun"/> workouts per run, in small batches saved one by one, so a big
/// library catches up over a few runs and a crash loses at most one batch.</item>
/// </list>
/// </summary>
public sealed class BackfillRoutes(
    IUnitOfWork uow,
    WorkoutRouteSync sync,
    ILogger<BackfillRoutes> logger
) : IScheduledJob
{
    public const string JobName = "route-backfill";
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(10);
    public const int MaxPerRun = 200;
    public const int BatchSize = 10;

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var done = await Process(MaxPerRun, ct);
        if (done > 0) logger.LogInformation("Route backfill processed {Count} workouts", done);
    }

    /// <summary>Processes up to <paramref name="limit"/> workouts across all users; returns how many.</summary>
    public async Task<int> Process(int limit, CancellationToken ct)
    {
        var users = await uow.Repo<IUserRepository>().WithCardioModuleOn(ct);
        var routes = uow.Repo<IActivityRouteRepository>();
        var workoutRepo = uow.Repo<ILoggedWorkoutRepository>();

        var processed = 0;
        foreach (var user in users)
        {
            while (processed < limit)
            {
                ct.ThrowIfCancellationRequested();
                var ids = await routes.WorkoutsNeedingRoute(user.Id, ActivityRoute.CurrentVersion, Math.Min(BatchSize, limit - processed), ct);
                if (ids.Count == 0) break;

                foreach (var id in ids)
                {
                    var workout = await workoutRepo.ById(id);
                    if (workout.HasValue) await sync.Sync(uow, workout.Value, ct);
                }

                await uow.Do(ct);
                processed += ids.Count;
            }
        }

        return processed;
    }
}
