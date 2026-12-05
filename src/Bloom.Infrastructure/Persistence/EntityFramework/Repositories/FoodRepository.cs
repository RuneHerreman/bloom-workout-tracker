using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class FoodRepository(DomainDbContext context)
    : EfCoreGenericRepository<Food, FoodId>(context), IFoodRepository
{
    public async Task<IReadOnlyList<Food>> ForUser(UserId userId, string? search = null, int limit = 200, CancellationToken ct = default)
    {
        var q = Context.Foods.Where(f => f.UserId == userId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            q = q.Where(f => EF.Functions.ILike(f.Name, pattern, "\\") || (f.Brand != null && EF.Functions.ILike(f.Brand, pattern, "\\")));
        }
        return await q.OrderBy(f => f.Name).Take(limit).ToListAsync(ct);
    }

    public Task<Food?> ByExternalId(UserId userId, FoodSource source, string externalId, CancellationToken ct = default) =>
        Context.Foods.FirstOrDefaultAsync(f => f.UserId == userId && f.Source == source && f.ExternalId == externalId, ct);
}
