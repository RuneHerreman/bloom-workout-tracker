using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.SickDays;

public interface ISickPeriodRepository : IRepository<SickPeriod, SickPeriodId>
{
    /// <summary>All of the user's sick periods, the latest first.</summary>
    Task<IReadOnlyList<SickPeriod>> ForUser(UserId userId, CancellationToken ct = default);
}
