using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>Generic foods by name, that can also be "down".</summary>
public sealed class StubGenericFoods(params string[] names) : IGenericFoods
{
    public bool Down { get; set; }
    public int Calls { get; private set; }

    /// <summary>The language the last call asked for.</summary>
    public string? LastLanguage { get; private set; }

    public async Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
        new(await ForMeal(query, limit, language, ct));

    public Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, string? language = null, CancellationToken ct = default)
    {
        Calls++;
        LastLanguage = language;
        if (Down) throw new FoodDatabaseUnavailableException("down");
        return Task.FromResult<IReadOnlyList<FoodCandidate>>(names
            .Where(n => n.Contains(name, StringComparison.OrdinalIgnoreCase))
            .Take(limit)
            .Select(n => new FoodCandidate($"usda:{n}", n, null, new FoodCandidateNutrients(100, 10, 10, 2, 1), null, FoodSource.Generic, "USDA"))
            .ToList());
    }
}
