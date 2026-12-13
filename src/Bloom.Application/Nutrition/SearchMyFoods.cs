using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date, for recently logged amounts.</param>
public sealed record SearchMyFoodsInput(string Query, DateOnly Today);

public sealed record SearchMyFoodsOutput(IReadOnlyList<FoundMealData> Meals, IReadOnlyList<FoundFoodData> Foods);

public sealed record FoundMealData(Guid SavedMealId, string Name, decimal Kcal);

/// <param name="UsualGrams">What you had last time; null when not logged lately.</param>
public sealed record FoundFoodData(Guid FoodId, string Name, string? Brand, decimal KcalPer100G, decimal? UsualGrams);

/// <summary>Your saved meals and foods (recently logged first) whose name contains the query (#132).</summary>
public class SearchMyFoods(
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods) : IUseCase<SearchMyFoodsInput, SearchMyFoodsOutput>
{
    private const int Limit = 15;

    public async Task<SearchMyFoodsOutput> Execute(SearchMyFoodsInput input, CancellationToken ct = default)
    {
        var query = input.Query.Trim();
        bool Matches(string name) => name.Contains(query, StringComparison.OrdinalIgnoreCase);

        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals
            .Where(m => Matches(m.Name)).Take(Limit)
            .Select(m => new FoundMealData(m.Id, m.Name, m.Totals.Kcal)).ToList();

        var recent = (await recentFoods.Execute(new GetRecentFoodsInput(input.Today), ct)).Foods;
        var usual = recent.ToDictionary(r => r.Food.Id, r => r.Grams);
        var foods = recent.Select(r => r.Food)
            .Concat((await ownFoods.Execute(new ListFoodsInput(), ct)).Foods.Where(f => !usual.ContainsKey(f.Id)))
            .Where(f => Matches(f.Name) || (f.Brand is not null && Matches(f.Brand))).Take(Limit)
            .Select(f => new FoundFoodData(f.Id, f.Name, f.Brand, f.Per100G.Kcal, usual.TryGetValue(f.Id, out var g) ? g : null))
            .ToList();

        return new SearchMyFoodsOutput(meals, foods);
    }
}
