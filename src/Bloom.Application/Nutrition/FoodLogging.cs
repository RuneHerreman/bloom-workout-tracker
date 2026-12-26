using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>What logging several things at once (copied entries, a saved meal) shares.</summary>
public static class FoodLogging
{
    /// <summary>
    /// The client id of the <paramref name="index"/>th entry logged by one request with client id
    /// <paramref name="group"/>: its last four hex digits XOR (index + 1). The web app works it out the same way
    /// (<c>itemClientId</c> in <c>features/food/outbox.ts</c>), so a replayed request logs nothing twice.
    /// </summary>
    public static Guid? ItemClientId(Guid? group, int index)
    {
        if (group is not { } g) return null;
        var s = g.ToString("D");
        var last = Convert.ToInt32(s[^4..], 16) ^ (index + 1);
        return Guid.Parse(s[..^4] + last.ToString("x4", System.Globalization.CultureInfo.InvariantCulture));
    }

    /// <summary>
    /// The user's foods behind these items as they are now, recipes worked out again from their ingredients' current
    /// values. A food that was deleted isn't in the result; its items log with the values they were saved with.
    /// </summary>
    internal static async Task<Dictionary<FoodId, Food>> CurrentFoods(
        IFoodRepository repo, UserId userId, IEnumerable<FoodId?> ids, CancellationToken ct)
    {
        var wanted = ids.OfType<FoodId>().Distinct().ToList();
        var foods = (await repo.WithIds(userId, wanted, ct)).ToDictionary(f => f.Id);
        foreach (var recipe in foods.Values.Where(f => f.IsRecipe).ToList())
            await Refresh(repo, recipe, ct);
        return foods;
    }

    /// <summary>A recipe takes its ingredients' current values, so a changed ingredient applies from the next log on.</summary>
    internal static async Task Refresh(IFoodRepository repo, Food food, CancellationToken ct)
    {
        if (!food.IsRecipe) return;
        var ingredients = await repo.WithIds(food.UserId, food.Ingredients.Select(i => i.FoodId).ToList(), ct);
        food.RefreshRecipe(ingredients);
        await repo.Save(food);
    }

    /// <summary>Logs one food with an amount, or a quick add, on <paramref name="day"/>. Saves nothing: the caller saves the day once.</summary>
    internal static async Task<FoodEntry> LogItem(
        IFoodRepository foods, ICurrentUser currentUser, FoodDay day, Guid? clientId, FoodEntryItem item, DateTime? at, CancellationToken ct)
    {
        if (item.FoodId is { } foodId)
        {
            if (item.Grams is not { } grams) throw new InvalidNutritionException("Say how much of the food you had.");
            NutritionInput.Grams(grams);
            var food = await OwnFood.Load(foods, currentUser, foodId);
            await Refresh(foods, food, ct);
            return day.LogFood(clientId, food, grams, item.ServingName, item.ServingCount, at);
        }
        if (item.Nutrients is { } nutrients)
        {
            NutritionInput.QuickName(item.Name);
            return day.QuickAdd(clientId, item.Name ?? "", NutritionInput.Nutrients(nutrients, per100G: false), at);
        }
        throw new InvalidNutritionException("Log a food with an amount, or calories and macros for a quick add.");
    }

    /// <summary>Logs the items in order on <paramref name="day"/>, each at the time <paramref name="at"/> gives (null: now).</summary>
    internal static List<FoodEntry> LogItems(
        FoodDay day, Guid? clientId, IReadOnlyList<MealItem> items, IReadOnlyDictionary<FoodId, Food> foods, Func<int, DateTime?>? at = null)
    {
        var logged = new List<FoodEntry>(items.Count);
        for (var i = 0; i < items.Count; i++)
        {
            var item = items[i];
            var food = item.FoodId is { } id && foods.TryGetValue(id, out var f) ? f : null;
            logged.Add(day.Repeat(ItemClientId(clientId, i), item, food, at?.Invoke(i)));
        }
        return logged;
    }
}
