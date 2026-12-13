using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>One thing eaten: a food id, a saved meal id, a name to look up, or a quick add (name with kcal).</summary>
public sealed record FoodItemRequest(
    Guid? FoodId = null, Guid? SavedMealId = null, string? Name = null, decimal? Grams = null,
    decimal? Kcal = null, decimal? ProteinG = null, decimal? CarbsG = null, decimal? FatG = null);

public sealed record LogFoodItemsInput(IReadOnlyList<FoodItemRequest> Items, DateOnly Date, DateTime? LoggedAt = null);

/// <param name="Logged">The names logged; empty when something was unclear, and then nothing was logged.</param>
public sealed record LogFoodItemsOutput(IReadOnlyList<string> Logged, IReadOnlyList<UnclearItemData> Unclear);

/// <param name="Item">The name or id asked for.</param>
/// <param name="Candidates">What it could be, to ask again by id; empty when nothing matches.</param>
public sealed record UnclearItemData(string Item, string Reason, IReadOnlyList<FoodCandidateData> Candidates);

public sealed record FoodCandidateData(Guid? FoodId, Guid? SavedMealId, string Name, string? Brand);

/// <summary>
/// Logs several things at once by id or name (#132). Everything is worked out first: a name that could be more than one
/// food returns the candidates and nothing is logged.
/// </summary>
public class LogFoodItems(
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<LogFoodEntryInput, LogFoodEntryOutput> logFood,
    IUseCase<LogSavedMealInput, LogSavedMealOutput> logMeal) : IUseCase<LogFoodItemsInput, LogFoodItemsOutput>
{
    public const int MaxItems = 30;

    public async Task<LogFoodItemsOutput> Execute(LogFoodItemsInput input, CancellationToken ct = default)
    {
        if (input.Items.Count is 0 or > MaxItems) throw new BloomGeneralException($"Give 1 to {MaxItems} items.");
        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var usual = (await recentFoods.Execute(new GetRecentFoodsInput(input.Date), ct)).Foods.ToDictionary(r => r.Food.Id, r => r.Grams);

        var unclear = new List<UnclearItemData>();
        var ready = new List<(string Name, Func<Task> Log)>();

        foreach (var item in input.Items)
        {
            if (item.Kcal is { } kcal)
            {
                if (string.IsNullOrWhiteSpace(item.Name))
                {
                    unclear.Add(new UnclearItemData("quick add", "A quick add needs a name.", []));
                    continue;
                }
                var values = new NutrientsData(kcal, item.ProteinG ?? 0, item.CarbsG ?? 0, item.FatG ?? 0);
                ready.Add((item.Name, () => logFood.Execute(
                    new LogFoodEntryInput(input.Date, Name: item.Name, Nutrients: values, LoggedAt: input.LoggedAt), ct)));
                continue;
            }

            var asked = item.Name ?? (item.FoodId ?? item.SavedMealId)?.ToString() ?? "item";
            var candidates = Find(item, meals, foods);
            if (candidates.Count != 1)
            {
                unclear.Add(new UnclearItemData(asked,
                    candidates.Count == 0 ? "Not found." : "More than one matches; ask which and use its id.", candidates));
                continue;
            }

            var found = candidates[0];
            if (found.SavedMealId is { } mealId)
                ready.Add((found.Name, () => logMeal.Execute(new LogSavedMealInput(mealId, input.Date, LoggedAt: input.LoggedAt), ct)));
            else if ((item.Grams ?? (usual.TryGetValue(found.FoodId!.Value, out var last) ? last : null)) is { } grams)
                ready.Add((found.Name, () => logFood.Execute(
                    new LogFoodEntryInput(input.Date, FoodId: found.FoodId, Grams: grams, LoggedAt: input.LoggedAt), ct)));
            else
                unclear.Add(new UnclearItemData(asked, "Say how many grams.", candidates));
        }

        if (unclear.Count > 0) return new LogFoodItemsOutput([], unclear);
        foreach (var (_, log) in ready) await log();
        return new LogFoodItemsOutput([.. ready.Select(r => r.Name)], []);
    }

    /// <summary>By id; by name the exact ones, else those that contain it.</summary>
    private static List<FoodCandidateData> Find(FoodItemRequest item, IReadOnlyList<SavedMealData> meals, IReadOnlyList<FoodData> foods)
    {
        List<FoodCandidateData> all =
        [
            .. meals.Select(m => new FoodCandidateData(null, m.Id, m.Name, null)),
            .. foods.Select(f => new FoodCandidateData(f.Id, null, f.Name, f.Brand)),
        ];
        if (item.FoodId is { } foodId) return all.Where(c => c.FoodId == foodId).ToList();
        if (item.SavedMealId is { } mealId) return all.Where(c => c.SavedMealId == mealId).ToList();
        if (string.IsNullOrWhiteSpace(item.Name)) return [];
        var name = item.Name.Trim();
        var exact = all.Where(c => string.Equals(c.Name, name, StringComparison.OrdinalIgnoreCase)).ToList();
        return exact.Count > 0 ? exact : all.Where(c => c.Name.Contains(name, StringComparison.OrdinalIgnoreCase)).Take(10).ToList();
    }
}
