using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <summary>
/// Gives activities with a route heart rate from what the watch recorded at the same time, read from the heart rate Bloom
/// already stored (never a request to the source):
/// <list type="bullet">
/// <item>Own heart rate missing or unusable (<see cref="HeartRateQuality.IsUsable"/>: zeros, a stuck sensor, mostly gaps):
/// replaced and marked with its source. Toggle: <c>feedback.substituteHeartRate</c> (default on).</item>
/// <item>Own heart rate usable but with gaps: only the gaps are filled, and each filled point is marked so it can be taken
/// out again. Toggle: <c>feedback.fillHeartRateGaps</c> (default off), overridden per activity by its own choice.</item>
/// <item>A track a recording app delivered (Strava): its readings are kept however few, and its gaps are filled with
/// either toggle on (<see cref="RecordedTrack.IsFromRecordingApp"/>).</item>
/// <item>Only while the health data and cardio modules are on; off means nothing new is stored, what was borrowed stays.</item>
/// <item>Re-runnable: a route is looked at again after <see cref="RetryAfter"/> only while its samples can still arrive
/// (or while it has gaps the setting doesn't fill yet); otherwise once. At most <see cref="MaxPerRun"/> per run, any age.</item>
/// </list>
/// Zone times are dropped with every change, so <c>RecalculateZoneTimes</c> counts them from the new heart rate.
/// Callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
public class SubstituteHeartRate(TimeProvider time, ILogger<SubstituteHeartRate> logger)
{
    public const int MaxPerRun = 50;
    public static readonly TimeSpan RetryAfter = TimeSpan.FromHours(6);
    /// <summary>Samples can arrive up to this long after the activity.</summary>
    public static readonly TimeSpan LateUploadWindow = TimeSpan.FromDays(3);
    private static readonly TimeSpan Never = TimeSpan.FromDays(3650);

    public async Task<int> Run(UserId userId, IUnitOfWork uow, CancellationToken ct)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue) return 0;
        var prefs = user.Value.Preferences;
        if (!prefs.HealthDataModule || !prefs.CardioModule || (!prefs.SubstituteHeartRate && !prefs.FillHeartRateGaps)) return 0;

        var now = time.GetUtcNow().UtcDateTime;
        var routes = uow.Repo<IActivityRouteRepository>();
        var candidates = await routes.NeedingHeartRate(userId, now - RetryAfter, MaxPerRun, ct);

        var changed = 0;
        foreach (var route in candidates)
        {
            ct.ThrowIfCancellationRequested();
            if (await Borrow(route, prefs.SubstituteHeartRate, prefs.FillHeartRateGaps, uow, now, ct)) changed++;
            await routes.Save(route);
        }

        if (candidates.Count > 0)
            logger.LogInformation("Heart rate for activities | User: {UserId} - Looked at: {Looked} - Changed: {Changed}", userId, candidates.Count, changed);
        return changed;
    }

    /// <summary>
    /// Replaces or fills one route's heart rate as the settings allow, and notes when to look again. Also used when the
    /// user switches gap filling on for one activity (<paramref name="fillGaps"/> then true).
    /// </summary>
    public static async Task<bool> Borrow(ActivityRoute route, bool substitute, bool fillGaps, IUnitOfWork uow, DateTime now, CancellationToken ct)
    {
        if (route is not { Stats: { StartedAtUtc: { } start, ElapsedSeconds: { } elapsed }, Streams: { } streams }) return false;
        var end = start.AddSeconds(elapsed);
        var late = end + LateUploadWindow > now; // samples may still come in
        // A recording app's readings count however few they are: the holes are filled, the readings stay.
        var fromApp = await RecordedTrack.IsFromRecordingApp(uow, route.LoggedWorkoutId);
        var minCoverage = fromApp ? 0 : HeartRateQuality.MinCoverage;
        var ownUsable = route.HeartRateSource is null && HeartRateQuality.IsUsable(streams.Hr, minCoverage);
        var hasGaps = HeartRateQuality.HasGaps(streams.Hr);

        // Nothing to do (good own heart rate without gaps, or one already borrowed): never again, unless the file changes.
        if (route.HeartRateSource is not null || (ownUsable && !hasGaps))
        {
            route.MarkHeartRateLookedUp(now + Never);
            return false;
        }
        var wantFill = route.HeartRateGapFill ?? (fillGaps || (fromApp && substitute));
        if (ownUsable ? !wantFill : !substitute)
        {
            // Switched off for now; looked at again later in case the setting changes.
            route.MarkHeartRateLookedUp(now);
            return false;
        }

        var stored = await StoredHeartRate.Between(uow, route.UserId, start, end.AddSeconds(1), ct);
        var aligned = stored is { } s
            ? HealthMapping.AlignHeartRate(streams, start, s.Samples, ownUsable ? 0 : HealthMapping.MinHeartRateCoverage)
            : null;
        if (aligned is null)
        {
            route.MarkHeartRateLookedUp(late ? now : now + Never);
            return false;
        }

        if (ownUsable)
        {
            var filled = route.FillHeartRateGaps(aligned, now, minCoverage) > 0;
            route.MarkHeartRateLookedUp(late ? now : now + Never);
            return filled;
        }
        route.SubstituteHeartRate(aligned, stored!.Value.Source, now, minCoverage);
        route.MarkHeartRateLookedUp(late ? now : now + Never);
        return true;
    }
}
