using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface ISavedMealRepository : IRepository<SavedMeal, SavedMealId>
{
    /// <summary>The user's saved meals, by name.</summary>
    Task<IReadOnlyList<SavedMeal>> ForUser(UserId userId, CancellationToken ct = default);
}
