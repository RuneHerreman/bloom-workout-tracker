using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

public sealed record NutrientsData(decimal Kcal, decimal ProteinG, decimal CarbsG, decimal FatG, decimal? FibreG = null);

public sealed record ServingSizeData(string Name, decimal Grams);

/// <summary>A food in the user's list as the API returns it.</summary>
public sealed record FoodData(
    Guid Id, string Name, string? Brand, NutrientsData Per100G, IReadOnlyList<ServingSizeData> Servings, string Source, string? ExternalId);

/// <param name="Meal">Breakfast, Lunch, Dinner or Snacks.</param>
/// <param name="FoodId">The food it was logged from; null for a quick add.</param>
/// <param name="Per100G">The food's values when it was logged; null for a quick add.</param>
public sealed record FoodEntryData(
    Guid Id, Guid? ClientId, string Meal, string Name, string? Brand, Guid? FoodId,
    decimal? Grams, string? ServingName, decimal? ServingCount, NutrientsData Nutrients, NutrientsData? Per100G);

/// <param name="Status">Complete, or Incomplete when not everything eaten was logged.</param>
/// <param name="Entries">In the order they were logged; group them by meal to show them.</param>
public sealed record FoodDayData(DateOnly Date, string Status, IReadOnlyList<FoodEntryData> Entries, NutrientsData Totals);

public sealed record NutritionTargetsData(int Kcal, int ProteinG, int CarbsG, int FatG);

internal static class NutritionMapping
{
    public static NutrientsData ToData(this Nutrients n) => new(n.Kcal, n.ProteinG, n.CarbsG, n.FatG, n.FibreG);

    public static FoodData ToData(this Food f) => new(
        f.Id.Value, f.Name, f.Brand, f.Per100G.ToData(),
        f.Servings.Select(s => new ServingSizeData(s.Name, s.Grams)).ToList(), f.Source.ToString(), f.ExternalId);

    public static FoodEntryData ToData(this FoodEntry e) => new(
        e.Id.Value, e.ClientId, e.Meal.ToString(), e.Name, e.Brand, e.FoodId?.Value,
        e.Grams, e.ServingName, e.ServingCount, e.Nutrients.ToData(), e.Per100G?.ToData());

    public static FoodDayData ToData(this FoodDay d) =>
        new(d.Date, d.Status.ToString(), d.Entries.Select(e => e.ToData()).ToList(), d.Totals.ToData());

    /// <summary>A day nothing was logged on yet: complete, empty.</summary>
    public static FoodDayData EmptyDay(DateOnly date) =>
        new(date, nameof(FoodDayStatus.Complete), [], Nutrients.Zero.ToData());

    public static NutritionTargetsData ToData(this NutritionTargets t) => new(t.Kcal, t.ProteinG, t.CarbsG, t.FatG);
}

/// <summary>Turns API input into domain values, so a bad value is a 400 with a reason instead of a domain exception.</summary>
internal static class NutritionInput
{
    /// <summary>Clients send their local date, which can be a day ahead of UTC.</summary>
    public static DateOnly LatestAllowedDate() => DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);
    public static readonly DateOnly EarliestAllowedDate = new(1900, 1, 1);

    public static void Date(DateOnly date)
    {
        if (date > LatestAllowedDate()) throw new InvalidNutritionException("The date can't be in the future.");
        if (date < EarliestAllowedDate) throw new InvalidNutritionException("The date is too far in the past.");
    }

    public static Meal Meal(string meal) =>
        Enum.TryParse<Meal>(meal, ignoreCase: true, out var m) && Enum.IsDefined(m)
            ? m
            : throw new InvalidNutritionException("Meal must be Breakfast, Lunch, Dinner or Snacks.");

    public static FoodDayStatus Status(string status) =>
        Enum.TryParse<FoodDayStatus>(status, ignoreCase: true, out var s) && Enum.IsDefined(s)
            ? s
            : throw new InvalidNutritionException("Status must be Complete or Incomplete.");

    public static Nutrients Nutrients(NutrientsData d, bool per100G)
    {
        if (new[] { d.Kcal, d.ProteinG, d.CarbsG, d.FatG, d.FibreG ?? 0 }.Any(v => v < 0))
            throw new InvalidNutritionException("Calories and macros can't be negative.");
        if (new[] { d.Kcal, d.ProteinG, d.CarbsG, d.FatG, d.FibreG ?? 0 }.Any(v => v >= Domain.Nutrition.ValueObjects.Nutrients.Max))
            throw new InvalidNutritionException("That's more than one entry can hold.");
        var n = Domain.Nutrition.ValueObjects.Nutrients.Create(d.Kcal, d.ProteinG, d.CarbsG, d.FatG, d.FibreG);
        if (per100G && !n.IsPlausiblePer100G())
            throw new InvalidNutritionException("Per 100 g a food has at most 900 kcal and 100 g of protein, carbs and fat together.");
        return n;
    }

    public static List<ServingSize> Servings(IReadOnlyList<ServingSizeData>? servings)
    {
        var list = servings ?? [];
        if (list.Count > Food.MaxServings)
            throw new InvalidNutritionException($"A food can have at most {Food.MaxServings} serving sizes.");
        foreach (var s in list)
        {
            if (string.IsNullOrWhiteSpace(s.Name) || s.Name.Trim().Length > ServingSize.MaxNameLength)
                throw new InvalidNutritionException($"A serving size needs a name of at most {ServingSize.MaxNameLength} characters.");
            if (s.Grams <= 0 || s.Grams > ServingSize.MaxGrams)
                throw new InvalidNutritionException($"A serving size weighs between 0 and {ServingSize.MaxGrams:0} g.");
        }
        if (list.Select(s => s.Name.Trim().ToLowerInvariant()).Distinct().Count() != list.Count)
            throw new InvalidNutritionException("Each serving size needs its own name.");
        return list.Select(s => ServingSize.Create(s.Name, s.Grams)).ToList();
    }

    public static void FoodNameAndBrand(string name, string? brand)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new InvalidNutritionException("A food needs a name.");
        if (name.Trim().Length > Food.MaxNameLength)
            throw new InvalidNutritionException($"A food's name is at most {Food.MaxNameLength} characters.");
        if (brand is not null && brand.Trim().Length > Food.MaxBrandLength)
            throw new InvalidNutritionException($"A brand is at most {Food.MaxBrandLength} characters.");
    }

    public static void Grams(decimal grams)
    {
        if (grams <= 0 || grams > FoodEntry.MaxGrams)
            throw new InvalidNutritionException($"The amount must be between 0 and {FoodEntry.MaxGrams:0} g.");
    }

    public static void QuickName(string? name)
    {
        if (name is not null && name.Trim().Length > FoodEntry.MaxNameLength)
            throw new InvalidNutritionException($"A name is at most {FoodEntry.MaxNameLength} characters.");
    }
}
