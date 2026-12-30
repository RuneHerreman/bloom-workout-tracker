using Aornis;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryLoggedWorkoutRepository : ILoggedWorkoutRepository
{
    private readonly Dictionary<LoggedWorkoutId, LoggedWorkout> _store = new();

    public IReadOnlyCollection<LoggedWorkout> All => _store.Values;

    public Task<bool> Exists(LoggedWorkoutId id)
        => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<LoggedWorkout>> ById(LoggedWorkoutId id)
    {
        _store.TryGetValue(id, out LoggedWorkout? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(LoggedWorkout aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(LoggedWorkout aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<Optional<LoggedWorkout>> ByClientId(UserId userId, Guid clientId, CancellationToken ct = default)
        => Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(lw => lw.UserId == userId && lw.ClientId == clientId)));

    public Task<Optional<LoggedWorkout>> ByExternalId(UserId userId, string externalId, CancellationToken ct = default)
        => Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(lw => lw.UserId == userId && lw.ExternalId == externalId)));

    public Task<IReadOnlyList<LoggedWorkout>> WithoutTrack(UserId userId, string source, int take, CancellationToken ct = default)
        => Task.FromResult<IReadOnlyList<LoggedWorkout>>([.. _store.Values
            .Where(lw => lw.UserId == userId
                         && (lw.ExternalId?.StartsWith(source + ":", StringComparison.Ordinal) == true || lw.Activity?.Source == source)
                         && lw.Activity?.TrackChecked != true && lw.LoggedExercises.All(e => e.GpxData is null))
            .OrderByDescending(lw => lw.LoggedAt)
            .Take(take)]);

    public int ByIdsCalls { get; private set; }

    public Task<IReadOnlyList<LoggedWorkout>> ByIds(UserId userId, IReadOnlyCollection<LoggedWorkoutId> ids, CancellationToken ct = default)
    {
        ByIdsCalls++;
        return Task.FromResult<IReadOnlyList<LoggedWorkout>>([.. _store.Values.Where(lw => lw.UserId == userId && ids.Contains(lw.Id))]);
    }

    public Task<IReadOnlySet<string>> GetExistingExternalIds(UserId userId, IEnumerable<string> externalIds, CancellationToken ct = default)
    {
        var idSet = externalIds.ToHashSet();
        var existing = _store.Values
            .Where(lw => lw.UserId == userId && lw.ExternalId != null && idSet.Contains(lw.ExternalId))
            .Select(lw => lw.ExternalId!)
            .ToHashSet();
        return Task.FromResult<IReadOnlySet<string>>(existing);
    }

    public Task<int> CountBetween(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default)
        => Task.FromResult(_store.Values.Count(lw => lw.UserId == userId && kinds.Include(lw.Kind) && lw.LoggedAt >= from && lw.LoggedAt < to));

    public Task<IReadOnlyList<LoggedWorkoutBrief>> LoggedBetween(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<LoggedWorkoutBrief>>([.. _store.Values
            .Where(lw => lw.UserId == userId && kinds.Include(lw.Kind) && lw.LoggedAt >= from && lw.LoggedAt < to)
            .OrderBy(lw => lw.LoggedAt)
            .Select(lw => new LoggedWorkoutBrief(lw.Id.Value, lw.Name, lw.LoggedAt))]);

    public Task<IReadOnlyList<ExternalLogBrief>> WithExternalId(UserId userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ExternalLogBrief>>([.. _store.Values.Where(lw => lw.UserId == userId && kinds.Include(lw.Kind) && lw.ExternalId != null)
            .Select(lw => new ExternalLogBrief(lw.Id.Value, lw.ExternalId!, lw.LoggedAt, lw.Activity?.ElapsedSeconds))]);
}
