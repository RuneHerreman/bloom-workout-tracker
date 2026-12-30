using Aornis;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

/// <summary>Routes in a dictionary; "workouts needing a route" is answered from the in-memory workout store.</summary>
public sealed class InMemoryActivityRouteRepository(InMemoryLoggedWorkoutRepository workouts) : IActivityRouteRepository
{
    private readonly Dictionary<ActivityRouteId, ActivityRoute> _store = new();

    public IReadOnlyCollection<ActivityRoute> All => _store.Values;

    public Task<bool> Exists(ActivityRouteId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<ActivityRoute>> ById(ActivityRouteId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(ActivityRoute aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(ActivityRoute aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<Optional<ActivityRoute>> ByWorkout(LoggedWorkoutId workoutId, int? exerciseOrder = null, CancellationToken ct = default) =>
        Task.FromResult(Optional.Of(_store.Values.Where(r => r.LoggedWorkoutId == workoutId && (exerciseOrder is null || r.ExerciseOrder == exerciseOrder))
            .OrderBy(r => r.ExerciseOrder).FirstOrDefault()));

    public Task<IReadOnlyList<ActivityRoute>> AllOfWorkout(LoggedWorkoutId workoutId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityRoute>>([.. _store.Values.Where(r => r.LoggedWorkoutId == workoutId).OrderBy(r => r.ExerciseOrder)]);

    public Task<IReadOnlyList<RoutePolyline>> Polylines(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, string? sport, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<RoutePolyline>>([.. Of(kinds)
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Polyline is not null && r.StartedAt >= from && r.StartedAt < to)
            .Where(r => sport is null || string.Equals(r.Sport, sport, StringComparison.OrdinalIgnoreCase))
            .OrderBy(r => r.StartedAt)
            .Select(r => new RoutePolyline(r.LoggedWorkoutId.Value, r.ExerciseOrder, r.StartedAt, r.Sport, r.Stats!.DistanceM, r.Polyline!))]);

    public Task<IReadOnlyList<RecordedRoute>> RecordedFrom(UserId userId, WorkoutKinds kinds, string sourceHash, DateTime from, DateTime to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<RecordedRoute>>([.. Of(kinds)
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && (r.SourceHash == sourceHash || (r.Stats!.StartedAtUtc >= from && r.Stats.StartedAtUtc < to)))
            .Select(r => new RecordedRoute(r.LoggedWorkoutId.Value, r.Stats!.StartedAtUtc, r.Stats.ElapsedSeconds, r.SourceHash))]);

    public Task<IReadOnlyList<ActivityRoute>> NeedingZoneTimes(UserId userId, string? fingerprint, int take, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityRoute>>([.. _store.Values
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed)
            .Where(r => fingerprint is null ? r.ZoneTimes is not null : r.ZoneTimes is null || r.ZoneTimes.Fingerprint != fingerprint)
            .OrderBy(r => r.StartedAt)
            .Take(take)]);

    public Task<IReadOnlyList<ActivityRoute>> NeedingHeartRate(UserId userId, DateTime retryBefore, int take, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityRoute>>([.. _store.Values
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.HeartRateSource is null
                        && r.Stats!.StartedAtUtc is not null && r.Stats.ElapsedSeconds > 0
                        && (r.HeartRateLookedUpAt is null || r.HeartRateLookedUpAt < retryBefore))
            .OrderBy(r => r.HeartRateLookedUpAt is not null).ThenBy(r => r.HeartRateLookedUpAt).ThenByDescending(r => r.StartedAt)
            .Take(take)]);

    public Task<IReadOnlyList<ActivityRoute>> NeedingWeather(UserId userId, DateTime startedBefore, DateTime retryBefore, int take, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityRoute>>([.. _store.Values
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Weather is null && r.Polyline is not null
                        && r.Stats!.StartedAtUtc is { } at && at < startedBefore
                        && (r.WeatherLookedUpAt is null || r.WeatherLookedUpAt < retryBefore)
                        && !ActivityRoute.IsIndoorSport(r.Sport))
            .OrderBy(r => r.WeatherLookedUpAt is not null).ThenBy(r => r.WeatherLookedUpAt).ThenByDescending(r => r.StartedAt)
            .Take(take)]);

    public Task<IReadOnlyList<ActivityRoute>> NeedingBestEfforts(UserId userId, int version, int take, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityRoute>>([.. _store.Values
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && (r.BestEfforts is null || r.BestEfforts.Version < version))
            .OrderBy(r => r.StartedAt)
            .Take(take)]);

    public Task<IReadOnlyList<RouteBestEfforts>> BestEffortsOf(UserId userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<RouteBestEfforts>>([.. Of(kinds)
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.BestEfforts is { Efforts.Count: > 0 })
            .OrderBy(r => r.StartedAt)
            .Select(r => new RouteBestEfforts(r.LoggedWorkoutId.Value, r.ExerciseOrder, r.StartedAt, r.Sport, r.BestEfforts!.Efforts))]);

    public Task<IReadOnlyList<HeartRatePeak>> HeartRatePeaks(UserId userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartRatePeak>>([.. Of(kinds)
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Stats?.MaxHr != null)
            .Select(r => new HeartRatePeak(r.Stats!.MaxHr!.Value, DateOnly.FromDateTime(r.StartedAt),
                workouts.All.FirstOrDefault(w => w.Id == r.LoggedWorkoutId)?.SessionRpe?.Value))]);

    public Task<IReadOnlyList<ActivityRoute>> OfSport(UserId userId, string sport, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityRoute>>([.. _store.Values.Where(r => r.UserId == userId && r.Status == RouteStatus.Processed && r.Sport == sport)]);

    public Task<IReadOnlyList<RouteEffort>> EffortsOf(UserId userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<RouteEffort>>([.. Of(kinds)
            .Where(r => r.UserId == userId && r.Status == RouteStatus.Processed)
            .Select(r => new RouteEffort(r.LoggedWorkoutId.Value, r.StartedAt, r.Sport, r.Stats!.DistanceM, r.Stats.MovingSeconds, r.Stats.ElapsedSeconds, r.Stats.AvgHr, r.ZoneTimes, r.Weather, r.Stats.ElevationGainM, r.BestEfforts?.Basis))]);

    public async Task<IReadOnlyList<LoggedWorkoutId>> WorkoutsNeedingRoute(UserId userId, int version, int take, CancellationToken ct = default)
    {
        var done = _store.Values.Where(r => r.Version >= version).Select(r => (r.LoggedWorkoutId, r.ExerciseOrder)).ToHashSet();
        return [.. workouts.All
            .Where(w => w.UserId == userId && w.LoggedExercises.Any(e => !string.IsNullOrEmpty(e.GpxData) && !done.Contains((w.Id, e.Order))))
            .OrderBy(w => w.LoggedAt)
            .Select(w => w.Id)
            .Take(take)];
    }

    private IEnumerable<ActivityRoute> Of(WorkoutKinds kinds) =>
        _store.Values.Where(r => kinds.Include(workouts.All.FirstOrDefault(w => w.Id == r.LoggedWorkoutId)?.Kind ?? WorkoutKind.Workout));
}
