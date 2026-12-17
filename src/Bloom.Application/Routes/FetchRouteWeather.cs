using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Routes;

/// <summary>
/// Looks up the weather of outdoor activities after their route is processed, so saving a workout never waits for (or
/// fails on) the weather provider.
/// <list type="bullet">
/// <item>Once per route: a route with weather is never asked about again; a new file is.</item>
/// <item>Indoor sports and tracks without a clock are never asked about.</item>
/// <item>Honours the module: users with Cardio &amp; routes off are skipped; stored weather is kept.</item>
/// <item>Provider down: the run stops at the first failure and the route is retried after <see cref="RetryAfter"/>.</item>
/// </list>
/// </summary>
public sealed class FetchRouteWeather(IUnitOfWork uow, IWeatherProvider weather, TimeProvider time, ILogger<FetchRouteWeather> logger)
    : IScheduledJob
{
    public const string JobName = "route-weather";
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(2);
    public static readonly TimeSpan RetryAfter = TimeSpan.FromHours(1);
    public const int MaxPerRun = 100;
    public const int BatchSize = 10;

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var found = await Process(MaxPerRun, ct);
        if (found > 0) logger.LogInformation("Fetched the weather of {Count} activities", found);
    }

    /// <summary>Asks about up to <paramref name="limit"/> routes across all users; returns how many got weather.</summary>
    public async Task<int> Process(int limit, CancellationToken ct)
    {
        var users = await uow.Repo<IUserRepository>().WithCardioModuleOn(ct);
        var routes = uow.Repo<IActivityRouteRepository>();
        var now = time.GetUtcNow().UtcDateTime;

        int asked = 0, found = 0;
        foreach (var user in users)
        {
            while (asked < limit)
            {
                ct.ThrowIfCancellationRequested();
                // An activity of the last hour has no weather to look back on yet.
                var batch = await routes.NeedingWeather(user.Id, now.AddHours(-1), now - RetryAfter, Math.Min(BatchSize, limit - asked), ct);
                if (batch.Count == 0) break;

                var reached = true;
                foreach (var route in batch)
                {
                    var start = route.Streams!;
                    var lookup = await weather.At(start.Lat[0], start.Lon[0], route.Stats!.StartedAtUtc!.Value, ct);
                    route.RecordWeather(lookup.Weather, now);
                    await routes.Save(route);
                    asked++;
                    if (lookup.Weather is not null) found++;
                    reached = lookup.Reached;
                    if (!reached) break;
                }

                await uow.Do(ct);
                if (!reached) return found;
            }
        }

        return found;
    }
}
