using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface IExpenditureHistoryRepository : IRepository<ExpenditureHistory, ExpenditureHistoryId>
{
    Task<ExpenditureHistory?> ForUser(UserId userId, CancellationToken ct = default);

    /// <summary>
    /// Which of <paramref name="users"/> need their estimates worked out: stale, calculated before
    /// <paramref name="calculatedBefore"/>, or with food logged and no history yet.
    /// </summary>
    Task<IReadOnlyList<UserId>> NeedingCalculation(
        IReadOnlyCollection<UserId> users, DateTime calculatedBefore, int limit, CancellationToken ct = default);
}
