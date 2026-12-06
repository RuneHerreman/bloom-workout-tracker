using Bloom.Application.Contracts.Ports;
using Microsoft.Extensions.Caching.Memory;

namespace Bloom.Infrastructure.OpenFoodFacts;

/// <summary>
/// Remembers answers from the food database for a while: products rarely change, and Open Food Facts limits how
/// often a client may search. Failures aren't cached, so the next search tries again.
/// </summary>
public sealed class CachedFoodDatabase(IFoodDatabase inner, IMemoryCache cache) : IFoodDatabase
{
    private static readonly TimeSpan SearchLifetime = TimeSpan.FromHours(1);
    private static readonly TimeSpan ProductLifetime = TimeSpan.FromDays(1);

    public async Task<IReadOnlyList<FoodCandidate>> Search(string query, int limit, CancellationToken ct = default)
    {
        var key = $"food-db:search:{limit}:{query.Trim().ToLowerInvariant()}";
        if (cache.TryGetValue(key, out IReadOnlyList<FoodCandidate>? hit) && hit is not null) return hit;
        var found = await inner.Search(query, limit, ct);
        cache.Set(key, found, SearchLifetime);
        return found;
    }

    public async Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default)
    {
        var key = $"food-db:barcode:{barcode}";
        if (cache.TryGetValue(key, out FoodCandidate? hit)) return hit;
        var found = await inner.ByBarcode(barcode, ct);
        cache.Set(key, found, found is null ? SearchLifetime : ProductLifetime);
        return found;
    }
}
