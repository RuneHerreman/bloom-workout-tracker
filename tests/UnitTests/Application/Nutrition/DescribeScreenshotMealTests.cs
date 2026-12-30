using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Infrastructure.GenericFoods;
using Bloom.Infrastructure.MealText;
using Microsoft.Extensions.Logging.Abstractions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>
/// #277: the tester's Dutch Describe text, from the word lists and typical portions to grams, so the pieces and the
/// products found in it stay found. The generic foods are USDA-named, read through the real word list and portion table.
/// </summary>
public sealed class DescribeScreenshotMealTests : ApplicationTestBase
{
    private const string Text =
        "wortelwrap, 3 sneetjes kalkoenfilet, 25g rucola, 1 eetlepel light witte kaas, 6 snoeptomaten, 4 radijzen, 1 mini komkommer";

    private static readonly DateOnly Today = new(2026, 12, 7);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private static GenericFood Usda(string name) => new() { Id = $"usda:{name}", Dataset = "USDA", Name = name, Kcal = 100, ProteinG = 10, CarbsG = 10, FatG = 2 };

    /// <summary>A few USDA foods, found the way the real database finds them: the query goes through the word list first.</summary>
    private sealed class UsdaCatalog(params GenericFood[] foods) : IGenericFoods
    {
        public async Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
            new(await ForMeal(query, limit, language, ct));

        public Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, string? language = null, CancellationToken ct = default)
        {
            var words = FoodIdentity.Words(EuropeanFoodWords.ToUsda(name, language));
            return Task.FromResult<IReadOnlyList<FoodCandidate>>(words.Count == 0 ? [] : foods
                .Where(f => words.All(w => f.Name.Contains(w, StringComparison.OrdinalIgnoreCase)))
                .Take(limit)
                .Select(f => GenericFoodDatabase.ToCandidate(f, language))
                .ToList());
        }
    }

    [Fact]
    public async Task Every_line_of_the_testers_meal_gets_a_food_and_its_pieces_become_grams()
    {
        var wortelwrap = new FoodCandidate("5400000000001", "Wortelwrap", "Delhaize", new FoodCandidateNutrients(250, 8, 40, 5, 2), null);
        var generic = new UsdaCatalog(Usda("Turkey breast, sliced"), Usda("Arugula, raw"), Usda("Cheese, cottage, lowfat"),
            Usda("Tomatoes, grape, raw"), Usda("Radishes, raw"), Usda("Cucumber, raw"));
        _user.UpdatePreferences(new PreferenceChanges { DescribeMeal = true });
        await UserRepository.Save(_user);
        var me = StubCurrentUser.With(_user.Id);
        var useCase = new ParseMealText(UnitOfWork, me, new RuleBasedMealTextParser(),
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me),
            generic, new StubFoodDatabase(wortelwrap), NullLogger<ParseMealText>.Instance);

        var parts = (await useCase.Execute(new ParseMealTextInput(Text, Today, null, "nl"))).Parts;

        Assert.Equal(7, parts.Count);
        Assert.All(parts, p => Assert.NotEmpty(p.Generic));   // "No result" nowhere
        Assert.Equal("OpenFoodFacts", parts[0].Generic[0].Food.Source);
        Assert.Equal(60m, parts[1].Generic[0].Grams);          // 3 slices of turkey
        Assert.Equal(25m, parts[2].Generic[0].Grams);          // 25 g rocket, as written
        Assert.Equal(15m, parts[3].Generic[0].Grams);          // a tablespoon
        Assert.Equal(90m, parts[4].Generic[0].Grams);          // 6 cherry tomatoes
        Assert.Equal(32m, parts[5].Generic[0].Grams);          // 4 radishes
    }
}
