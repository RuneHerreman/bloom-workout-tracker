using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Goals;

public interface IGoalRepository : IRepository<Goal, GoalId>
{
    /// <summary>All of the user's goals, archived ones too, oldest first.</summary>
    Task<IReadOnlyList<Goal>> ForUser(UserId userId, CancellationToken ct = default);
}
