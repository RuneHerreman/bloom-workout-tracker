using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class FoodRepository(DomainDbContext context)
    : EfCoreGenericRepository<Food, FoodId>(context), IFoodRepository
{
    /// <summary>
    /// The user's foods, every word typed in the name or the brand ("skyr albert heijn" finds Skyr by Albert Heijn). When
    /// that finds nothing, typos are forgiven (<see cref="FuzzyWords"/>): "skur" finds Skyr, closest first.
    /// </summary>
    public async Task<IReadOnlyList<Food>> ForUser(UserId userId, string? search = null, int limit = 200, CancellationToken ct = default)
    {
        var q = Context.Foods.Where(f => f.UserId == userId);
        var words = search?.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries) ?? [];
        foreach (var word in words)
        {
            var pattern = $"%{word.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            q = q.Where(f => EF.Functions.ILike(f.Name, pattern, "\\") || (f.Brand != null && EF.Functions.ILike(f.Brand, pattern, "\\")));
        }
        var found = await q.OrderBy(f => f.Name).Take(limit).ToListAsync(ct);
        return found.Count > 0 || words.Length == 0 ? found : await Fuzzy(userId, search!, limit, ct);
    }

    private async Task<IReadOnlyList<Food>> Fuzzy(UserId userId, string search, int limit, CancellationToken ct)
    {
        var query = FuzzyWords.Words(search);
        if (query.Count == 0) return [];
        // Names and brands only: a user's library is small enough to compare in memory.
        var names = await Context.Foods.Where(f => f.UserId == userId).Select(f => new { f.Id, f.Name, f.Brand }).ToListAsync(ct);
        var ids = names
            .Select(f => (f.Id, f.Name, Edits: FuzzyWords.Distance(query, FuzzyWords.Words($"{f.Name} {f.Brand}"))))
            .Where(f => f.Edits != null)
            .OrderBy(f => f.Edits).ThenBy(f => f.Name, StringComparer.Ordinal)
            .Take(limit)
            .Select(f => f.Id)
            .ToList();
        if (ids.Count == 0) return [];
        var foods = await Context.Foods.Where(f => ids.Contains(f.Id)).ToListAsync(ct);
        return ids.Select(id => foods.First(f => f.Id == id)).ToList();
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
