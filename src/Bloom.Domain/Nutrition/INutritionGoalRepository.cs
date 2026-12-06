using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface INutritionGoalRepository : IRepository<NutritionGoal, NutritionGoalId>
{
    Task<NutritionGoal?> ForUser(UserId userId, CancellationToken ct = default);
    Task<IReadOnlyList<NutritionGoal>> ForUsers(IReadOnlyCollection<UserId> userIds, CancellationToken ct = default);
}
