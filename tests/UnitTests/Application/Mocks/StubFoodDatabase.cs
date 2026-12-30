using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>A food database with a fixed list of products, that can also be "down".</summary>
public sealed class StubFoodDatabase(params FoodCandidate[] products) : IFoodDatabase
{
    public bool Down { get; set; }
    public int Calls { get; private set; }

    /// <summary>The countries the last search asked for.</summary>
    public IReadOnlyList<string>? LastCountries { get; private set; }

    /// <summary>The language the last search asked for.</summary>
    public string? LastLanguage { get; private set; }

    /// <summary>The search found only part (a combined database with one source down).</summary>
    public bool Incomplete { get; set; }

    public Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default)
    {
        Calls++;
        LastCountries = countries;
        LastLanguage = language;
        if (Down) throw new FoodDatabaseUnavailableException("down");
        return Task.FromResult(new FoodSearchResult(products
            .Where(p => p.Name.Contains(query, StringComparison.OrdinalIgnoreCase))
            .Take(limit)
            .ToList(), Incomplete));
    }

    public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default)
    {
        Calls++;
        if (Down) throw new FoodDatabaseUnavailableException("down");
        return Task.FromResult(products.FirstOrDefault(p => p.ExternalId == barcode));
    }
}
