using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GenericFoods;
using Microsoft.Extensions.Logging.Abstractions;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>A generic food that only matches a typo never outranks what the products have for the words as typed.</summary>
public sealed class CombinedFoodDatabaseGuessTests
{
    private sealed class Fixed(FoodSearchResult result) : IFoodDatabase
    {
        public Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) => Task.FromResult(result);
        public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default) => Task.FromResult<FoodCandidate?>(null);
    }

    private static FoodCandidate Food(string name) => new(name, name, null, new FoodCandidateNutrients(1, 1, 1, 1, 1), null);

    [Fact]
    public async Task Guesses_come_after_the_products_and_stay_listed_when_those_fill_the_list()
    {
        var database = new CombinedFoodDatabase(
            new Fixed(new FoodSearchResult([Food("Skor toffee bar")], Guessed: true)),
            new Fixed(new FoodSearchResult([Food("Skyr 1"), Food("Skyr 2"), Food("Skyr 3")])),
            NullLogger<CombinedFoodDatabase>.Instance);

        var found = (await database.Search("skyr", 3)).Found;

        Assert.Equal(["Skyr 1", "Skyr 2", "Skor toffee bar"], found.Select(f => f.Name));
    }
}
