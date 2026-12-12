using Aornis;
using Bloom.Domain.Health;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryHeartRateDayRepository : IHeartRateDayRepository
{
    private readonly Dictionary<HeartRateDayId, HeartRateDay> _store = new();

    public Task<bool> Exists(HeartRateDayId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<HeartRateDay>> ById(HeartRateDayId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(HeartRateDay aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(HeartRateDay aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<HeartRateDay>> OnDate(UserId userId, DateOnly date, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartRateDay>>([.. _store.Values.Where(d => d.UserId == userId && d.Date == date)]);

    public Task<IReadOnlyList<HeartRateDay>> BySourceAndDates(UserId userId, HealthDataSource source, IReadOnlyCollection<DateOnly> dates, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartRateDay>>([.. _store.Values.Where(d => d.UserId == userId && d.Source == source && dates.Contains(d.Date))]);

    public Task<IReadOnlyList<HeartRateDay>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartRateDay>>([.. _store.Values.Where(d => d.UserId == userId && d.Source == source)]);

    public Task<IReadOnlyList<HeartRateDaySummary>> Summaries(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartRateDaySummary>>([.. _store.Values
            .Where(d => d.UserId == userId && d.Date >= from && d.Date <= to)
            .OrderBy(d => d.Date)
            .Select(d => new HeartRateDaySummary(d.Date, d.Source, d.SampleCount, d.AvgBpm, d.MinBpm, d.MaxBpm, d.UpdatedAt))]);
}
