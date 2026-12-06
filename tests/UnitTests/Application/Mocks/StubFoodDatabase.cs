using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>A food database with a fixed list of products, that can also be "down".</summary>
public sealed class StubFoodDatabase(params FoodCandidate[] products) : IFoodDatabase
{
    public bool Down { get; set; }
    public int Calls { get; private set; }

    public Task<IReadOnlyList<FoodCandidate>> Search(string query, int limit, CancellationToken ct = default)
    {
        Calls++;
        if (Down) throw new FoodDatabaseUnavailableException("down");
        return Task.FromResult<IReadOnlyList<FoodCandidate>>(products
            .Where(p => p.Name.Contains(query, StringComparison.OrdinalIgnoreCase))
            .Take(limit)
            .ToList());
    }

    public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default)
    {
        Calls++;
        if (Down) throw new FoodDatabaseUnavailableException("down");
        return Task.FromResult(products.FirstOrDefault(p => p.Barcode == barcode));
    }
}
