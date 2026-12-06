using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class NutritionGoalRepository(DomainDbContext context)
    : EfCoreGenericRepository<NutritionGoal, NutritionGoalId>(context), INutritionGoalRepository
{
    public Task<NutritionGoal?> ForUser(UserId userId, CancellationToken ct = default) =>
        Context.NutritionGoals.FirstOrDefaultAsync(g => g.UserId == userId, ct);

    public async Task<IReadOnlyList<NutritionGoal>> ForUsers(IReadOnlyCollection<UserId> userIds, CancellationToken ct = default)
    {
        var ids = userIds.ToList();
        return await Context.NutritionGoals.Where(g => ids.Contains(g.UserId)).ToListAsync(ct);
    }
}
