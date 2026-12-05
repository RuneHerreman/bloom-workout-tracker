using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class NutritionTargetsRepository(DomainDbContext context)
    : EfCoreGenericRepository<NutritionTargets, NutritionTargetsId>(context), INutritionTargetsRepository
{
    public Task<NutritionTargets?> ForUser(UserId userId, CancellationToken ct = default) =>
        Context.NutritionTargets.FirstOrDefaultAsync(t => t.UserId == userId, ct);
}
