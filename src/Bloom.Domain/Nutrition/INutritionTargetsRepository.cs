using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface INutritionTargetsRepository : IRepository<NutritionTargets, NutritionTargetsId>
{
    Task<NutritionTargets?> ForUser(UserId userId, CancellationToken ct = default);
}
