using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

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
/// food returns the candidates and nothing is logged. Then every item or none (one save), so asking again after a
/// refused item logs nothing twice (#380).
/// </summary>
public class LogFoodItems(
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<LogFoodItems> logger) : IUseCase<LogFoodItemsInput, LogFoodItemsOutput>
{
    public const int MaxItems = 30;

    public async Task<LogFoodItemsOutput> Execute(LogFoodItemsInput input, CancellationToken ct = default)
    {
        if (input.Items.Count is 0 or > MaxItems) throw new BloomGeneralException($"Give 1 to {MaxItems} items.");
        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var usual = (await recentFoods.Execute(new GetRecentFoodsInput(input.Date), ct)).Foods.ToDictionary(r => r.Food.Id, r => r.Grams);

        var unclear = new List<UnclearItemData>();
        var ready = new List<(string Name, Guid? SavedMealId, FoodEntryItem? Item)>();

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
                ready.Add((item.Name, null, new FoodEntryItem(Name: item.Name, Nutrients: values)));
                continue;
            }

            var asked = item.Name ?? (item.FoodId ?? item.SavedMealId)?.ToString() ?? "item";
            var candidates = Find(item, meals, foods);
            if (candidates.Count != 1)
            {
                unclear.Add(FoodNames.Unclear(asked, candidates));
                continue;
            }

            var found = candidates[0];
            if (found.SavedMealId is { } mealId)
                ready.Add((found.Name, mealId, null));
            else if ((item.Grams ?? (usual.TryGetValue(found.FoodId!.Value, out var last) ? last : null)) is { } grams)
                ready.Add((found.Name, null, new FoodEntryItem(found.FoodId, grams)));
            else
                unclear.Add(new UnclearItemData(asked, "Say how many grams.", candidates));
        }

        if (unclear.Count > 0) return new LogFoodItemsOutput([], unclear);
        await LogAll(input, ready, ct);
        return new LogFoodItemsOutput([.. ready.Select(r => r.Name)], []);
    }

    private async Task LogAll(
        LogFoodItemsInput input, IReadOnlyList<(string Name, Guid? SavedMealId, FoodEntryItem? Item)> ready, CancellationToken ct)
    {
        NutritionInput.FoodDate(input.Date);
        var userId = currentUser.UserId;
        var days = uow.Repo<IFoodDayRepository>();
        var foods = uow.Repo<IFoodRepository>();
        var day = await days.OnDate(userId, input.Date, ct) ?? FoodDay.Create(userId, input.Date);
        var at = NutritionInput.LoggedAt(day, input.LoggedAt);

        foreach (var (_, savedMealId, item) in ready)
        {
            if (savedMealId is { } mealId)
            {
                var meal = await OwnSavedMeal.Load(uow.Repo<ISavedMealRepository>(), currentUser, mealId);
                var current = await FoodLogging.CurrentFoods(foods, userId, meal.Items.Select(i => i.FoodId), ct);
                FoodLogging.LogItems(day, null, meal.Items, current, _ => at);
            }
            else
            {
                await FoodLogging.LogItem(foods, currentUser, day, null, item!, at, ct);
            }
        }

        await days.Save(day);
        await ExpenditureSync.MarkStale(uow, userId, ct);
        await uow.Do(ct);
        logger.LogInformation("Food items logged | User: {UserId} - Date: {Date} - Count: {Count}", userId, input.Date, ready.Count);
    }

    private static List<FoodCandidateData> Find(FoodItemRequest item, IReadOnlyList<SavedMealData> meals, IReadOnlyList<FoodData> foods) =>
        FoodNames.Match(
            [.. meals.Select(m => new FoodCandidateData(null, m.Id, m.Name, null)), .. foods.Select(FoodNames.Candidate)],
            item.FoodId ?? item.SavedMealId, item.Name);
}
