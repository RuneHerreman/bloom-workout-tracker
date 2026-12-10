using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public interface IWellnessCheckInRepository : IRepository<WellnessCheckIn, WellnessCheckInId>
{
    /// <summary>The user's check-ins with a date in [from, to] (inclusive), oldest first. One per day at most.</summary>
    Task<IReadOnlyList<WellnessCheckIn>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default);
}
