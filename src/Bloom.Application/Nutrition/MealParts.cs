namespace Bloom.Application.Nutrition;

/// <summary>A saved meal or a recipe, picked by id or name (#290).</summary>
internal sealed record PickedMeal(SavedMealData? Meal, FoodData? Recipe)
{
    public string Name => Meal?.Name ?? Recipe!.Name;
}

/// <summary>One line of a saved meal or recipe, with what it holds per 100 g.</summary>
/// <param name="Editable">False for a quick add or a food deleted since: it is kept as it is.</param>
internal sealed record MealLine(int Place, Guid? FoodId, string Name, double Grams, Macros Per100G, string? ServingName, decimal? ServingCount, bool Editable);

/// <summary>What the meal tools share: picking a saved meal or recipe, its lines, and saving changed lines back.</summary>
internal static class MealParts
{
    public static List<FoodCandidateData> Candidates(IReadOnlyList<SavedMealData> meals, IReadOnlyList<FoodData> foods) =>
    [
        .. meals.Select(m => new FoodCandidateData(null, m.Id, m.Name, null)),
        .. foods.Where(f => f.Recipe is not null).Select(FoodNames.Candidate),
    ];

    /// <summary>The saved meal or recipe meant, or why it isn't clear.</summary>
    public static (PickedMeal? Meal, UnclearItemData? Unclear) Pick(
        Guid? id, string? name, IReadOnlyList<SavedMealData> meals, IReadOnlyList<FoodData> foods)
    {
        var candidates = FoodNames.Match(Candidates(meals, foods), id, name);
        if (candidates.Count != 1)
            return (null, FoodNames.Unclear(name ?? id?.ToString() ?? "meal", candidates));
        var picked = candidates[0];
        return picked.SavedMealId is { } mealId
            ? (new PickedMeal(meals.First(m => m.Id == mealId), null), null)
            : (new PickedMeal(null, foods.First(f => f.Id == picked.FoodId)), null);
    }

    public static List<MealLine> Lines(PickedMeal picked, IReadOnlyList<FoodData> foods)
    {
        var own = foods.Select(f => f.Id).ToHashSet();
        if (picked.Recipe?.Recipe is { } recipe)
            return recipe.Ingredients.Select((i, at) => new MealLine(
                at, i.FoodId, i.Name, (double)i.Grams, Macros.Of(i.Per100G, 100), i.ServingName, i.ServingCount, true)).ToList();
        return picked.Meal!.Items.Select((i, at) =>
        {
            var grams = (double)(i.Grams ?? 0);
            var per100 = grams > 0 ? Macros.Of(i.Nutrients, 100 * 100 / grams) : default;
            return new MealLine(at, i.FoodId, i.Name, grams, per100, i.ServingName, i.ServingCount,
                i.FoodId is { } id && own.Contains(id) && grams > 0);
        }).ToList();
    }

    public static NutrientsData Totals(IEnumerable<(Macros Per100G, double Grams)> lines)
    {
        var sum = lines.Aggregate(default(Macros), (total, l) => total + MealTuning.At(l.Per100G, l.Grams));
        return new NutrientsData(Round(sum.Kcal), Round(sum.Protein), Round(sum.Carbs), Round(sum.Fat));
    }

    public static decimal Round(double value) => Math.Round((decimal)value, 1);

    /// <summary>A recipe's values per serving; null when it doesn't say how many servings it makes.</summary>
    public static NutrientsData? PerServing(FoodData recipe)
    {
        if (recipe.Recipe is not { Servings: > 0 } r) return null;
        var serving = (double)r.TotalGrams / r.Servings.Value;
        var m = Macros.Of(recipe.Per100G, serving);
        return new NutrientsData(Round(m.Kcal), Round(m.Protein), Round(m.Carbs), Round(m.Fat));
    }

    public static UpdateRecipeInput Recipe(FoodData recipe, IEnumerable<RecipeIngredientInput> ingredients, decimal? cookedGrams, int? servings) =>
        new(recipe.Id, recipe.Name, [.. ingredients], cookedGrams, servings, recipe.Recipe?.Description, recipe.Recipe?.Steps, recipe.Icon);

    public static UpdateSavedMealInput Meal(SavedMealData meal, IEnumerable<SavedMealLine> lines) =>
        new(meal.Id, meal.Name, [.. lines], meal.Icon, meal.Description);
}
