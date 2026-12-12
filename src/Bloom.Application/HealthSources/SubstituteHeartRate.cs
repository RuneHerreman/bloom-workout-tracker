using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <summary>
/// Gives activities that have a route but no heart rate one from a health source, for just that activity's time window
/// (never a bulk import of samples). The borrowed heart rate is stored in the route's streams and marked as
/// <see cref="the source"/>; an activity's own heart rate is never touched.
/// <list type="bullet">
/// <item>Toggle: <c>feedback.substituteHeartRate</c> (default on), and only while the health data and cardio modules are on:
/// off means no request to the source and nothing new stored; what was borrowed already is kept.</item>
/// <item>Re-runnable: a route is looked up once; one that found nothing is retried after <see cref="RetryAfter"/> while the
/// activity is still recent (watches upload late), then left alone.</item>
/// <item>Bounded: at most <see cref="MaxPerRun"/> activities per run, newest first, from the last <see cref="LookBackDays"/> days.</item>
/// </list>
/// Zone times are dropped with the substitution, so <c>RecalculateZoneTimes</c> counts them from the new heart rate.
/// Callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
public class SubstituteHeartRate(TimeProvider time, ILogger<SubstituteHeartRate> logger)
{
    public const int MaxPerRun = 20;
    public const int LookBackDays = 90;
    public static readonly TimeSpan RetryAfter = TimeSpan.FromHours(6);
    /// <summary>Samples can arrive up to this long after the activity.</summary>
    public static readonly TimeSpan LateUploadWindow = TimeSpan.FromDays(3);

    public async Task<int> Run(IHealthDataSource client, ActivitySourceConnection conn, string accessToken, IUnitOfWork uow, CancellationToken ct)
    {
        var user = await uow.Repo<IUserRepository>().ById(conn.UserId);
        if (!user.HasValue) return 0;
        var prefs = user.Value.Preferences;
        if (!prefs.SubstituteHeartRate || !prefs.HealthDataModule || !prefs.CardioModule) return 0;

        var now = time.GetUtcNow().UtcDateTime;
        var routes = uow.Repo<IActivityRouteRepository>();
        var candidates = await routes.NeedingHeartRate(conn.UserId, now.AddDays(-LookBackDays), now - RetryAfter, MaxPerRun, ct);

        var substituted = 0;
        foreach (var route in candidates)
        {
            ct.ThrowIfCancellationRequested();
            if (route is not { Stats: { StartedAtUtc: { } start, ElapsedSeconds: { } elapsed }, Streams: { } streams }) continue;
            var end = start.AddSeconds(elapsed);

            var samples = await client.GetHeartRate(accessToken, new DateTimeOffset(start, TimeSpan.Zero), new DateTimeOffset(end, TimeSpan.Zero).AddSeconds(1), ct);
            var aligned = HealthMapping.AlignHeartRate(streams, start, samples);
            if (aligned is null)
            {
                // Nothing yet: ask again later while it can still arrive, otherwise this is the one and only look.
                route.MarkHeartRateLookedUp(end + LateUploadWindow > now ? now : now.AddDays(3650));
                await routes.Save(route);
                continue;
            }

            route.SubstituteHeartRate(aligned, client.Origin.HeartRateOrigin(), now);
            await routes.Save(route);
            substituted++;
        }

        if (candidates.Count > 0)
            logger.LogInformation("Heart rate from {Source} | User: {UserId} - Looked up: {Looked} - Substituted: {Substituted}", client.Name, conn.UserId, candidates.Count, substituted);
        return substituted;
    }
}
