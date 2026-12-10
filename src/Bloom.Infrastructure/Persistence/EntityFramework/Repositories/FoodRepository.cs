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

    public async Task<IReadOnlyList<Food>> WithIds(UserId userId, IReadOnlyCollection<FoodId> ids, CancellationToken ct = default)
    {
        if (ids.Count == 0) return [];
        var list = ids.Distinct().ToList();
        return await Context.Foods.Where(f => f.UserId == userId && list.Contains(f.Id)).ToListAsync(ct);
    }

    public Task<Food?> ByExternalId(UserId userId, FoodSource source, string externalId, CancellationToken ct = default) =>
        Context.Foods.FirstOrDefaultAsync(f => f.UserId == userId && f.Source == source && f.ExternalId == externalId, ct);

    public async Task<IReadOnlyList<Food>> ByBarcode(UserId userId, string code, CancellationToken ct = default) =>
        await Context.Foods.Where(f => f.UserId == userId && f.Barcodes.Any(b => b.Code == code)).OrderBy(f => f.CreatedAt).ToListAsync(ct);

    public async Task<IReadOnlyList<Food>> WithExternalIds(UserId userId, FoodSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default)
    {
        if (externalIds.Count == 0) return [];
        var ids = externalIds.ToList();
        return await Context.Foods
            .Where(f => f.UserId == userId && f.Source == source && f.ExternalId != null && ids.Contains(f.ExternalId))
            .ToListAsync(ct);
    }
}
