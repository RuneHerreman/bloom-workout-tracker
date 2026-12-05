using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Routes;

/// <summary>
/// Brings the time in zone stored on every route in step with its user's current heart-rate zones: after the zones are
/// edited, every activity is recounted; after they are removed, the stored counting is dropped.
/// <list type="bullet">
/// <item>Re-runnable: a route is picked only while its stored counting differs from the zones' fingerprint, so a finished
/// recount (or a crash halfway) never repeats work.</item>
/// <item>Honours the module: users with Cardio &amp; routes off are skipped entirely (no background work); their stored
/// counting is kept and caught up when they switch it back on.</item>
/// <item>Bounded: at most <see cref="MaxPerRun"/> routes per run, saved in batches of <see cref="BatchSize"/>.</item>
/// </list>
/// </summary>
public sealed class RecalculateZoneTimes(IUnitOfWork uow, ILogger<RecalculateZoneTimes> logger) : IScheduledJob
{
    public const string JobName = "zone-time-recalculation";
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);
    public const int MaxPerRun = 500;
    public const int BatchSize = 25;

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var done = await Process(MaxPerRun, ct);
        if (done > 0) logger.LogInformation("Recounted time in zone for {Count} activities", done);
    }

    /// <summary>Recounts up to <paramref name="limit"/> routes across all users; returns how many.</summary>
    public async Task<int> Process(int limit, CancellationToken ct)
    {
        var users = await uow.Repo<IUserRepository>().WithCardioModuleOn(ct);
        var routes = uow.Repo<IActivityRouteRepository>();

        var processed = 0;
        foreach (var user in users)
        {
            var zones = user.HeartRateZones;
            while (processed < limit)
            {
                ct.ThrowIfCancellationRequested();
                var batch = await routes.NeedingZoneTimes(user.Id, zones?.Fingerprint, Math.Min(BatchSize, limit - processed), ct);
                if (batch.Count == 0) break;

                foreach (var route in batch)
                {
                    route.SetZoneTimes(zones is null ? null : ZoneTimeCalculator.Calculate(route.Streams!, route.Stats!, zones));
                    await routes.Save(route);
                }

                await uow.Do(ct);
                processed += batch.Count;
            }
        }

        return processed;
    }
}
