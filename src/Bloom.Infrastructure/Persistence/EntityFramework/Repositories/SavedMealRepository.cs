using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class SavedMealRepository(DomainDbContext context)
    : EfCoreGenericRepository<SavedMeal, SavedMealId>(context), ISavedMealRepository
{
    public async Task<IReadOnlyList<SavedMeal>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.SavedMeals.Where(m => m.UserId == userId).OrderBy(m => m.Name).ToListAsync(ct);
}
