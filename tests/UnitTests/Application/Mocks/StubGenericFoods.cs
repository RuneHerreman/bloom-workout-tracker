using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>Generic foods by name, that can also be "down".</summary>
public sealed class StubGenericFoods(params string[] names) : IGenericFoods
{
    public bool Down { get; set; }
    public int Calls { get; private set; }

    public Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, CancellationToken ct = default)
    {
        Calls++;
        if (Down) throw new FoodDatabaseUnavailableException("down");
        return Task.FromResult<IReadOnlyList<FoodCandidate>>(names
            .Where(n => n.Contains(name, StringComparison.OrdinalIgnoreCase))
            .Take(limit)
            .Select(n => new FoodCandidate($"usda:{n}", n, null, new FoodCandidateNutrients(100, 10, 10, 2, 1), null, FoodSource.Generic, "USDA"))
            .ToList());
    }
}
