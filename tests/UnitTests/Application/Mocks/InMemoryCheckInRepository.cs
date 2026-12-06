using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryCheckInRepository : ICheckInRepository
{
    private readonly Dictionary<CheckInId, CheckIn> _store = new();

    public IReadOnlyCollection<CheckIn> All => _store.Values;

    public Task<bool> Exists(CheckInId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<CheckIn>> ById(CheckInId id)
    {
        _store.TryGetValue(id, out CheckIn? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(CheckIn aggregateRoot)
    {
        // Like the unique index on (UserId, WeekStart).
        if (_store.Values.Any(c => c.Id != aggregateRoot.Id && c.UserId == aggregateRoot.UserId && c.WeekStart == aggregateRoot.WeekStart))
            throw new InvalidOperationException("A check-in for this week already exists.");
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(CheckIn aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<CheckIn?> ForWeek(UserId userId, DateOnly weekStart, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(c => c.UserId == userId && c.WeekStart == weekStart));

    public Task<CheckIn?> LastBefore(UserId userId, DateOnly weekStart, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.Where(c => c.UserId == userId && c.WeekStart < weekStart).MaxBy(c => c.WeekStart));

    public Task<CheckIn?> LatestPending(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.Where(c => c.UserId == userId && c.Status == CheckInStatus.Pending).MaxBy(c => c.WeekStart));

    public Task<IReadOnlySet<UserId>> UsersWithCheckIn(IReadOnlyCollection<UserId> userIds, DateOnly weekStart, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlySet<UserId>>(_store.Values.Where(c => userIds.Contains(c.UserId) && c.WeekStart == weekStart).Select(c => c.UserId).ToHashSet());
}
