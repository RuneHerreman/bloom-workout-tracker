using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface ICheckInRepository : IRepository<CheckIn, CheckInId>
{
    Task<CheckIn?> ForWeek(UserId userId, DateOnly weekStart, CancellationToken ct = default);
    /// <summary>The newest check-in from before <paramref name="weekStart"/>, whatever its status.</summary>
    Task<CheckIn?> LastBefore(UserId userId, DateOnly weekStart, CancellationToken ct = default);
    /// <summary>The newest check-in that still waits for an answer.</summary>
    Task<CheckIn?> LatestPending(UserId userId, CancellationToken ct = default);
    /// <summary>Which of these users already have a check-in for the week.</summary>
    Task<IReadOnlySet<UserId>> UsersWithCheckIn(IReadOnlyCollection<UserId> userIds, DateOnly weekStart, CancellationToken ct = default);
}
