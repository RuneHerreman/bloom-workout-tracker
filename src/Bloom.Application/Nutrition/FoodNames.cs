namespace Bloom.Application.Nutrition;

/// <summary>An ingredient as an assistant gives it: one of your foods by id or name, with an amount (#290).</summary>
/// <param name="Grams">Left out: the portion named, else what you had last time.</param>
/// <param name="ServingName">A portion of the food ("scoop"), counted by <paramref name="ServingCount"/> (1 when left out).</param>
public sealed record IngredientRequest(
    Guid? FoodId = null, string? Name = null, decimal? Grams = null, string? ServingName = null, decimal? ServingCount = null);

/// <summary>An ingredient worked out from a request.</summary>
internal sealed record FoundIngredient(FoodData Food, decimal Grams, string? ServingName, decimal? ServingCount);

/// <summary>Finding foods, saved meals and recipes by name the way <c>log_food</c> does: an unclear name is never guessed.</summary>
internal static class FoodNames
{
    public const string NotFound = "Not found.";
    public const string MoreThanOne = "More than one matches; ask which and use its id.";

    /// <summary>By id; by name the exact ones, else those that contain it.</summary>
    public static List<FoodCandidateData> Match(IEnumerable<FoodCandidateData> all, Guid? id, string? name)
    {
        if (id is { } wanted) return all.Where(c => c.FoodId == wanted || c.SavedMealId == wanted).ToList();
        if (string.IsNullOrWhiteSpace(name)) return [];
        var list = all.ToList();
        var trimmed = name.Trim();
        var exact = list.Where(c => string.Equals(c.Name, trimmed, StringComparison.OrdinalIgnoreCase)).ToList();
        return exact.Count > 0 ? exact : list.Where(c => c.Name.Contains(trimmed, StringComparison.OrdinalIgnoreCase)).Take(10).ToList();
    }

    public static UnclearItemData Unclear(string asked, IReadOnlyList<FoodCandidateData> candidates) =>
        new(asked, candidates.Count == 0 ? NotFound : MoreThanOne, candidates);

    public static FoodCandidateData Candidate(FoodData food) => new(food.Id, null, food.Name, food.Brand);

    /// <summary>
    /// Works out every ingredient; whatever is unclear (a name that matches none or several, an amount that can't be told)
    /// comes back instead, so the caller saves nothing.
    /// </summary>
    public static (List<FoundIngredient> Found, List<UnclearItemData> Unclear) Ingredients(
        IReadOnlyList<IngredientRequest> items, IReadOnlyList<FoodData> foods, IReadOnlyDictionary<Guid, decimal> usual, bool recipes)
    {
        var all = foods.Where(f => recipes || f.Recipe is null).Select(Candidate).ToList();
        var byId = foods.ToDictionary(f => f.Id);
        var found = new List<FoundIngredient>();
        var unclear = new List<UnclearItemData>();
        foreach (var item in items)
        {
            var asked = item.Name ?? item.FoodId?.ToString() ?? "ingredient";
            var candidates = Match(all, item.FoodId, item.Name);
            if (candidates.Count != 1)
            {
                unclear.Add(Unclear(asked, candidates));
                continue;
            }

            var food = byId[candidates[0].FoodId!.Value];
            if (Amount(item, food, usual) is { } grams) found.Add(new FoundIngredient(food, grams, item.ServingName, item.ServingName is null ? null : item.ServingCount ?? 1));
            else if (item.ServingName is not null)
                unclear.Add(new UnclearItemData(asked, $"{food.Name} has no portion called '{item.ServingName}'; say how many grams.", candidates));
            else unclear.Add(new UnclearItemData(asked, "Say how many grams.", candidates));
        }
        return (found, unclear);
    }

    private static decimal? Amount(IngredientRequest item, FoodData food, IReadOnlyDictionary<Guid, decimal> usual)
    {
        if (item.Grams is { } grams) return grams;
        if (item.ServingName is { } portion)
            return food.Servings.FirstOrDefault(s => string.Equals(s.Name, portion.Trim(), StringComparison.OrdinalIgnoreCase)) is { } serving
                ? Math.Round(serving.Grams * (item.ServingCount ?? 1), 1)
                : null;
        return usual.TryGetValue(food.Id, out var last) ? last : null;
    }
}
