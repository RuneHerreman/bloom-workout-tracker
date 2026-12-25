using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Routes;

/// <summary>
/// Finds the best efforts of every route that has none yet (routes processed before this feature existed) or whose efforts
/// were found by an older <see cref="BestEffortCalculator.Version"/>. It reads the stored streams: no file is parsed again.
/// <list type="bullet">
/// <item>Re-runnable: a route is picked only while its efforts are missing or outdated; a route with nothing to report
/// stores an empty list, so it is not looked at again.</item>
/// <item>Honours the module: users with Cardio &amp; routes off are skipped entirely (no background work); their stored
/// efforts are kept and caught up when they switch it back on.</item>
/// <item>Bounded: at most <see cref="MaxPerRun"/> routes per run, saved in batches of <see cref="BatchSize"/>.</item>
/// </list>
/// </summary>
public sealed class RecalculateBestEfforts(IUnitOfWork uow, ILogger<RecalculateBestEfforts> logger) : IScheduledJob
{
    public const string JobName = "best-efforts-recalculation";
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);
    public const int MaxPerRun = 500;
    public const int BatchSize = 25;

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var done = await Process(MaxPerRun, ct);
        if (done > 0) logger.LogInformation("Found best efforts for {Count} activities", done);
    }

    /// <summary>Calculates up to <paramref name="limit"/> routes across all users; returns how many.</summary>
    public async Task<int> Process(int limit, CancellationToken ct)
    {
        var users = await uow.Repo<IUserRepository>().WithCardioModuleOn(ct);
        var routes = uow.Repo<IActivityRouteRepository>();

        var processed = 0;
        foreach (var user in users)
        {
            var kinds = new Dictionary<string, EffortSport>();
            while (processed < limit)
            {
                ct.ThrowIfCancellationRequested();
                var batch = await routes.NeedingBestEfforts(user.Id, BestEffortCalculator.Version, Math.Min(BatchSize, limit - processed), ct);
                if (batch.Count == 0) break;

                foreach (var route in batch)
                {
                    if (!kinds.TryGetValue(route.Sport, out var kind))
                    {
                        var exercise = await uow.Repo<IExerciseRepository>().ByNameForUser(route.Sport, user.Id, ct);
                        kinds[route.Sport] = kind = BestEffortCatalogue.SportOf(route.Sport, exercise.HasValue ? exercise.Value.Discipline : null);
                    }
                    route.SetBestEfforts(BestEffortCalculator.Calculate(kind, route.Streams!));
                    await routes.Save(route);
                }

                await uow.Do(ct);
                processed += batch.Count;
            }
        }

        return processed;
    }
}
