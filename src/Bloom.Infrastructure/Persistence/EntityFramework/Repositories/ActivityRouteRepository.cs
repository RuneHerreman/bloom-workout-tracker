using Aornis;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class ActivityRouteRepository(DomainDbContext context)
    : EfCoreGenericRepository<ActivityRoute, ActivityRouteId>(context), IActivityRouteRepository
{
    public async Task<Optional<ActivityRoute>> ByWorkout(LoggedWorkoutId workoutId, int? exerciseOrder = null, CancellationToken ct = default)
    {
        var query = Context.ActivityRoutes.Where(r => r.LoggedWorkoutId == workoutId);
        if (exerciseOrder is { } order) query = query.Where(r => r.ExerciseOrder == order);
        var route = await query.OrderBy(r => r.ExerciseOrder).FirstOrDefaultAsync(ct);
        return Optional.Of(route);
    }

    public async Task<IReadOnlyList<ActivityRoute>> AllOfWorkout(LoggedWorkoutId workoutId, CancellationToken ct = default) =>
        await Context.ActivityRoutes.Where(r => r.LoggedWorkoutId == workoutId).OrderBy(r => r.ExerciseOrder).ToListAsync(ct);

    public async Task<IReadOnlyList<RoutePolyline>> Polylines(UserId userId, DateTime from, DateTime to, string? sport, CancellationToken ct = default)
    {
        var query = Context.ActivityRoutes.AsNoTracking()
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.StartedAt >= from && r.StartedAt < to);
        if (sport is not null)
        {
            // ILIKE with the wildcards escaped = case-insensitive equality.
            var pattern = sport.Replace("\\", "\\\\").Replace("%", @"\%").Replace("_", @"\_");
            query = query.Where(r => EF.Functions.ILike(r.Sport, pattern));
        }

        // Project to the few columns a heatmap needs, so the streams document is never read.
        return await query
            .OrderBy(r => r.StartedAt)
            .Select(r => new RoutePolyline(r.LoggedWorkoutId.Value, r.ExerciseOrder, r.StartedAt, r.Sport, r.Stats!.DistanceM, r.Polyline!))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ActivityRoute>> NeedingZoneTimes(UserId userId, string? fingerprint, int take, CancellationToken ct = default)
    {
        var processed = Context.ActivityRoutes.Where(r => r.UserId == userId && r.Status == RouteStatus.Processed);
        // No zones: only routes still carrying an old counting are stale. Zones: those never counted or counted with other bounds.
        var stale = fingerprint is null
            ? processed.Where(r => r.ZoneTimes != null)
            : processed.Where(r => r.ZoneTimes == null || r.ZoneTimes.Fingerprint != fingerprint);
        return await stale.OrderBy(r => r.StartedAt).Take(take).ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ActivityRoute>> NeedingHeartRate(UserId userId, DateTime retryBefore, int take, CancellationToken ct = default) =>
        await Context.ActivityRoutes
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.HeartRateSource == null
                        && r.Stats!.StartedAtUtc != null && r.Stats.ElapsedSeconds > 0
                        && (r.HeartRateLookedUpAt == null || r.HeartRateLookedUpAt < retryBefore))
            // Never looked at first, then the longest waiting.
            .OrderBy(r => r.HeartRateLookedUpAt != null).ThenBy(r => r.HeartRateLookedUpAt).ThenByDescending(r => r.StartedAt)
            .Take(take)
            .ToListAsync(ct);

    public async Task<IReadOnlyList<ActivityRoute>> NeedingWeather(
        UserId userId, DateTime startedBefore, DateTime retryBefore, int take, CancellationToken ct = default)
    {
        var query = Context.ActivityRoutes
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Weather == null
                        && r.Stats!.StartedAtUtc != null && r.Stats.StartedAtUtc < startedBefore
                        && (r.WeatherLookedUpAt == null || r.WeatherLookedUpAt < retryBefore));
        foreach (var word in ActivityRoute.IndoorSportWords)
        {
            var pattern = $"%{word}%";
            query = query.Where(r => !EF.Functions.ILike(r.Sport, pattern));
        }

        return await query
            .OrderBy(r => r.WeatherLookedUpAt != null).ThenBy(r => r.WeatherLookedUpAt).ThenByDescending(r => r.StartedAt)
            .Take(take)
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ActivityRoute>> NeedingBestEfforts(UserId userId, int version, int take, CancellationToken ct = default) =>
        await Context.ActivityRoutes
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && (r.BestEfforts == null || r.BestEfforts.Version < version))
            .OrderBy(r => r.StartedAt)
            .Take(take)
            .ToListAsync(ct);

    public async Task<IReadOnlyList<RouteBestEfforts>> BestEffortsOf(UserId userId, CancellationToken ct = default)
    {
        // Only the small best-efforts document and a few columns: the streams document is never read.
        var rows = await Context.ActivityRoutes.AsNoTracking()
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.BestEfforts != null)
            .OrderBy(r => r.StartedAt)
            .Select(r => new { r.LoggedWorkoutId, r.ExerciseOrder, r.StartedAt, r.Sport, r.BestEfforts })
            .ToListAsync(ct);
        return [.. rows.Where(r => r.BestEfforts!.Efforts.Count > 0)
            .Select(r => new RouteBestEfforts(r.LoggedWorkoutId.Value, r.ExerciseOrder, r.StartedAt, r.Sport, r.BestEfforts!.Efforts))];
    }

    public async Task<IReadOnlyList<HeartRatePeak>> HeartRatePeaks(UserId userId, CancellationToken ct = default)
    {
        var rows = await Context.ActivityRoutes.AsNoTracking()
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Stats!.MaxHr != null)
            .Select(r => new { r.Stats!.MaxHr, r.StartedAt, Rpe = Context.LoggedWorkouts.Where(w => w.Id == r.LoggedWorkoutId).Select(w => w.SessionRpe).FirstOrDefault() })
            .ToListAsync(ct);
        return [.. rows.Select(r => new HeartRatePeak(r.MaxHr!.Value, DateOnly.FromDateTime(r.StartedAt), r.Rpe?.Value))];
    }

    public async Task<IReadOnlyList<ActivityRoute>> OfSport(UserId userId, string sport, CancellationToken ct = default) =>
        await Context.ActivityRoutes.Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Sport == sport).ToListAsync(ct);

    public async Task<IReadOnlyList<RouteEffort>> EffortsOf(UserId userId, CancellationToken ct = default) =>
        await Context.ActivityRoutes.AsNoTracking()
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed)
            .Select(r => new RouteEffort(r.LoggedWorkoutId.Value, r.StartedAt, r.Sport, r.Stats!.DistanceM, r.Stats.MovingSeconds, r.Stats.ElapsedSeconds, r.Stats.AvgHr, r.ZoneTimes, r.Weather, r.Stats.ElevationGainM, r.BestEfforts!.Basis))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<LoggedWorkoutId>> WorkoutsNeedingRoute(UserId userId, int version, int take, CancellationToken ct = default)
    {
        var upToDate = Context.ActivityRoutes.Where(r => r.UserId == userId && r.Version >= version);
        // A workout needs work when any of its exercises with a file has no up-to-date route of its own.
        return await Context.LoggedWorkouts.AsNoTracking()
            .Where(w => w.UserId == userId
                        && w.LoggedExercises.Any(e => e.GpxData != null && e.GpxData != ""
                                                      && !upToDate.Any(r => r.LoggedWorkoutId == w.Id && r.ExerciseOrder == e.Order)))
            .OrderBy(w => w.LoggedAt)
            .Select(w => w.Id)
            .Take(take)
            .ToListAsync(ct);
    }
}
