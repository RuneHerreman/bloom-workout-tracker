using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>Energy and macros, plus every other known nutrient by catalog key (see <c>GET /api/food/nutrients</c>).</summary>
public sealed record NutrientsData(
    decimal Kcal, decimal ProteinG, decimal CarbsG, decimal FatG, decimal? FibreG = null,
    IReadOnlyDictionary<string, decimal>? Other = null);

public sealed record ServingSizeData(string Name, decimal Grams);

/// <summary>A food in the user's list as the API returns it.</summary>
/// <param name="Recipe">Set when the food is a recipe: what it's made of. Its Per100G is worked out from these.</param>
/// <param name="Icon">The picture chosen for it (an emoji); null = guessed from the name.</param>
/// <param name="CreatedAt">When it was added, for sorting your library.</param>
/// <param name="UpdatedAt">When it last changed, for sorting your library.</param>
public sealed record FoodData(
    Guid Id, string Name, string? Brand, NutrientsData Per100G, IReadOnlyList<ServingSizeData> Servings, string Source, string? ExternalId,
    RecipeData? Recipe = null, string? Icon = null, DateTime? CreatedAt = null, DateTime? UpdatedAt = null,
    IReadOnlyList<string>? Barcodes = null);

/// <param name="Per100G">The ingredient's values when the recipe was last saved or logged.</param>
public sealed record RecipeIngredientData(
    Guid FoodId, string Name, decimal Grams, NutrientsData Per100G, string? ServingName = null, decimal? ServingCount = null);

/// <param name="CookedGrams">The weight once made; null = the ingredients' weight together.</param>
/// <param name="Servings">How many servings it makes; adds a "serving" portion.</param>
/// <param name="TotalGrams">The weight the values per 100 g are spread over.</param>
public sealed record RecipeData(
    IReadOnlyList<RecipeIngredientData> Ingredients, decimal? CookedGrams, int? Servings, decimal TotalGrams,
    string? Description, IReadOnlyList<string> Steps);

/// <summary>One thing in a saved meal: a food and amount, or a quick add (no foodId).</summary>
public sealed record MealItemData(
    Guid? FoodId, string Name, string? Brand, decimal? Grams, string? ServingName, decimal? ServingCount, NutrientsData Nutrients);

public sealed record SavedMealData(Guid Id, string Name, IReadOnlyList<MealItemData> Items, NutrientsData Totals, string? Icon = null, string? Description = null);

/// <summary>A food logged lately, with the amount logged last time.</summary>
/// <param name="TimesAround">How often it was logged around the time asked for (0 without one).</param>
public sealed record RecentFoodData(FoodData Food, decimal Grams, string? ServingName, decimal? ServingCount, int TimesLogged, int TimesAround = 0);

/// <param name="FoodId">The food it was logged from; null for a quick add.</param>
/// <param name="Per100G">The food's values when it was logged; null for a quick add.</param>
/// <param name="Imported">From an import (a MacroFactor export): a quick add whose amount is only shown.</param>
/// <param name="IsWater">Drinking water: its grams are millilitres that count toward the day's water; shown without calories or macros.</param>
public sealed record FoodEntryData(
    Guid Id, Guid? ClientId, string Name, string? Brand, Guid? FoodId,
    decimal? Grams, string? ServingName, decimal? ServingCount, NutrientsData Nutrients, NutrientsData? Per100G, DateTime LoggedAt, bool Imported = false,
    string? Source = null, string? Amount = null, bool IsWater = false);

/// <param name="Status">Complete, or Incomplete when not everything eaten was logged.</param>
/// <param name="Entries">By time eaten (LoggedAt).</param>
/// <param name="Coverage">Per nutrient (fibre and the other nutrients), the share of the day's calories from foods that
/// know it, 0–1; missing = no food does. See <see cref="NutrientCoverage"/>.</param>
public sealed record FoodDayData(
    DateOnly Date, string Status, IReadOnlyList<FoodEntryData> Entries, NutrientsData Totals,
    IReadOnlyDictionary<string, decimal>? Coverage = null);

/// <param name="From">The first day these targets apply to.</param>
/// <param name="DayKind">Training or Rest when the two differ (#130); null when every day is the same.</param>
/// <param name="Average">The weekly average behind a training or rest day: what the targets are set to. Null without a split.</param>
public sealed record NutritionTargetsData(
    DateOnly From, int Kcal, int ProteinG, int CarbsG, int FatG, string? DayKind = null, AverageTargetsData? Average = null, int? BreakfastCarbsG = null);

public sealed record AverageTargetsData(int Kcal, int ProteinG, int CarbsG, int FatG);

/// <summary>What a day's steps add to its calorie target (#133).</summary>
/// <param name="ExtraSteps">Steps above your normal; negative for a quieter day.</param>
/// <param name="NeedsData">Too few days with steps to know your normal; nothing is changed.</param>
public sealed record StepAdjustmentData(int Kcal, int ExtraSteps, bool NeedsData);

/// <summary>One nutrient's target on a day.</summary>
/// <param name="Min">The goal: aim for at least this much (catalog unit); null = none.</param>
/// <param name="Max">The limit: stay under this; null = none.</param>
/// <param name="Source">Reference, Custom (your own) or Off (you switched its target off).</param>
/// <param name="Basis">Where the numbers come from ("EFSA PRI, men; limit EFSA UL"), or "Your own".</param>
/// <param name="ReferenceMin">The reference goal, also when yours replaces it (the editor's starting point).</param>
/// <param name="ReferenceMax">The reference limit, likewise.</param>
public sealed record NutrientTargetData(
    string Key, decimal? Min, decimal? Max, string Source, string? Basis, decimal? ReferenceMin, decimal? ReferenceMax);

/// <param name="Nutrients">Every nutrient with a target (or switched off), catalog order; energy and macros aren't here.</param>
/// <param name="SexMissing">No sex in the profile: values that differ use the lower of men's and women's.</param>
/// <param name="HasCalorieTargets">Calorie targets set: per-calorie limits need them, and your own targets are saved with them.</param>
public sealed record NutrientTargetsData(DateOnly Date, IReadOnlyList<NutrientTargetData> Nutrients, bool SexMissing, bool HasCalorieTargets);

/// <param name="Goal">Lose, Maintain or Gain.</param>
/// <param name="RatePct">% of body weight per week (always positive; 0 when maintaining).</param>
/// <param name="Split">Balanced, LowFat or LowCarb: how the calories after protein split between carbs and fat.</param>
/// <param name="CheckInDay">Monday … Sunday.</param>
/// <param name="TrainingShiftPct">% more calories on training days than the average (#130); 0 = the same every day.</param>
/// <param name="TargetWeightKg">The weight to reach (#193); null = none. The check-in suggests maintenance once the trend gets there.</param>
public sealed record NutritionGoalData(
    string Goal, decimal RatePct, decimal ProteinPerKg, string Split, string CheckInDay, int TrainingShiftPct = 0, decimal? TargetWeightKg = null);

/// <summary>A weekly check-in's suggestion (#111).</summary>
/// <param name="WeekStart">The Monday of its week.</param>
/// <param name="ExpenditureKcal">The expenditure estimate it started from.</param>
/// <param name="PreviousKcal">The calorie target when it ran; null without targets.</param>
/// <param name="FloorApplied">The goal would have gone below the safe minimum (resting energy × 1.1), so the minimum is suggested.</param>
/// <param name="Limited">The change was held to <see cref="CheckInMath.MaxWeeklyChange"/> kcal.</param>
/// <param name="Status">Pending, Accepted or Skipped.</param>
public sealed record CheckInData(
    Guid Id, DateOnly WeekStart, int ExpenditureKcal, int? PreviousKcal, int Kcal, int ProteinG, int CarbsG, int FatG,
    bool FloorApplied, bool Limited, string Status);

/// <summary>Nutrients per 100 g of a product from a food database; any value can be missing.</summary>
/// <param name="Other">Every other nutrient the database gives, by catalog key. Send it back in <c>per100G.other</c> to keep it.</param>
public sealed record ProductNutrientsData(
    decimal? Kcal, decimal? ProteinG, decimal? CarbsG, decimal? FatG, decimal? FibreG,
    IReadOnlyDictionary<string, decimal>? Other = null);

/// <summary>A food from a public food database, not yet in the user's foods.</summary>
/// <param name="ExternalId">The database's id: a barcode (Open Food Facts) or the dataset's code ("usda:173944"). Send it back with <paramref name="Source"/> to save it.</param>
/// <param name="Source">"OpenFoodFacts" for branded products, "Generic" for curated whole foods.</param>
/// <param name="Dataset">For generic foods, the dataset they come from ("USDA").</param>
/// <param name="Servings">The database's serving and common portions ("1 medium" = 118 g).</param>
/// <param name="Complete">Calories and macros are all there and plausible, so it can be saved as it is.
/// When false, ask the user to fill in or correct the values before saving.</param>
public sealed record ProductData(
    string ExternalId, string Source, string? Dataset, string Name, string? Brand, ProductNutrientsData Per100G, IReadOnlyList<ServingSizeData> Servings, bool Complete);

internal static class NutritionMapping
{
    public static NutrientsData ToData(this Nutrients n) => new(n.Kcal, n.ProteinG, n.CarbsG, n.FatG, n.FibreG, n.Other);

    public static FoodData ToData(this Food f) => new(
        f.Id.Value, f.Name, f.Brand, f.Per100G.ToData(),
        f.Servings.Select(s => new ServingSizeData(s.Name, s.Grams)).ToList(), f.Source.ToString(), f.ExternalId,
        f.IsRecipe
            ? new RecipeData(f.Ingredients.Select(i => new RecipeIngredientData(
                    i.FoodId.Value, i.Name, i.Grams, i.Per100G.ToData(), i.ServingName, i.ServingCount)).ToList(),
                f.CookedGrams, f.RecipeServings, f.RecipeGrams, f.Description, f.Steps)
            : null,
        f.Icon, DateTime.SpecifyKind(f.CreatedAt, DateTimeKind.Utc), DateTime.SpecifyKind(f.UpdatedAt, DateTimeKind.Utc),
        f.Barcodes.Select(b => b.Display).ToList());

    public static MealItemData ToData(this MealItem i) => new(
        i.FoodId?.Value, i.Name, i.Brand, i.Grams, i.ServingName, i.ServingCount, i.Nutrients.ToData());

    public static SavedMealData ToData(this SavedMeal m) =>
        new(m.Id.Value, m.Name, m.Items.Select(i => i.ToData()).ToList(), m.Totals.ToData(), m.Icon, m.Description);

    public static FoodEntryData ToData(this FoodEntry e) => new(
        e.Id.Value, e.ClientId, e.Name, e.Brand, e.FoodId?.Value,
        e.Grams, e.ServingName, e.ServingCount, e.Nutrients.ToData(), e.Per100G?.ToData(),
        DateTime.SpecifyKind(e.LoggedAt, DateTimeKind.Utc), e.Imported, e.Source, e.AmountText, e.IsWater);

    public static FoodDayData ToData(this FoodDay d) =>
        new(d.Date, d.Status.ToString(), d.Entries.OrderBy(e => e.LoggedAt).Select(e => e.ToData()).ToList(), d.Totals.ToData(),
            NutrientCoverage.Of(d.Entries.Select(e => e.Nutrients).ToList()));

    /// <summary>A day nothing was logged on yet: complete, empty.</summary>
    public static FoodDayData EmptyDay(DateOnly date) =>
        new(date, nameof(FoodDayStatus.Complete), [], Nutrients.Zero.ToData(), new Dictionary<string, decimal>());

    public static NutritionTargetsData ToData(this DailyTargets t) => new(t.From, t.Kcal, t.ProteinG, t.CarbsG, t.FatG);

    public static NutritionGoalData ToData(this NutritionGoal g) =>
        new(g.Goal.ToString(), g.RatePct, g.ProteinPerKg, g.Split.ToString(), g.CheckInDay.ToString(), g.TrainingShiftPct, g.TargetWeightKg);

    public static CheckInData ToData(this CheckIn c) =>
        new(c.Id.Value, c.WeekStart, c.ExpenditureKcal, c.PreviousKcal, c.Kcal, c.ProteinG, c.CarbsG, c.FatG,
            c.FloorApplied, c.Limited, c.Status.ToString());

    public static ProductData ToData(this FoodCandidate c)
    {
        var n = c.Per100G;
        var servings = new List<ServingSizeData>();
        if (c.ServingGrams is > 0 and <= ServingSize.MaxGrams) servings.Add(new ServingSizeData("1 serving", c.ServingGrams.Value));
        servings.AddRange((c.Portions ?? [])
            .Where(p => p.Grams is > 0 and <= ServingSize.MaxGrams && p.Name.Trim().Length is > 0 and <= ServingSize.MaxNameLength)
            .Select(p => new ServingSizeData(p.Name.Trim(), p.Grams)));
        servings = servings.DistinctBy(s => s.Name.ToLowerInvariant()).Take(Food.MaxServings).ToList();
        return new ProductData(c.ExternalId, c.Source.ToString(), c.Dataset, c.Name, c.Brand,
            new ProductNutrientsData(n.Kcal, n.ProteinG, n.CarbsG, n.FatG, n.FibreG, n.Other ?? new Dictionary<string, decimal>()), servings,
            IsComplete(n) && (c.Source != FoodSource.OpenFoodFacts || !LabelCheck.Contradicts(n)));
    }

    private static bool IsComplete(FoodCandidateNutrients n)
    {
        if (n.Kcal is not { } k || n.ProteinG is not { } p || n.CarbsG is not { } c || n.FatG is not { } f) return false;
        if (new[] { k, p, c, f, n.FibreG ?? 0 }.Any(v => v < 0)) return false;
        return Nutrients.Create(k, p, c, f, n.FibreG).IsPlausiblePer100G();
    }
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

    /// <summary>
    /// A day food is logged on or read for: any day ahead is fine, to plan meals. What depends on what really happened
    /// (expenditure, check-ins, targets from a date) keeps <see cref="Date"/>, and the expenditure only reads days up to
    /// today, so planned food never counts as eaten.
    /// </summary>
    public static void FoodDate(DateOnly date)
    {
        if (date < EarliestAllowedDate) throw new InvalidNutritionException("The date is too far in the past.");
    }

    /// <summary>A time to log at must fall on the day (in some time zone); null means now.</summary>
    public static DateTime? LoggedAt(FoodDay day, DateTime? at)
    {
        if (at is not { } time) return null;
        var utc = time.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(time, DateTimeKind.Utc) : time.ToUniversalTime();
        return day.IsTimeOnDay(utc) ? utc : throw new InvalidNutritionException("That time isn't on this day.");
    }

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
        var other = d.Other ?? new Dictionary<string, decimal>();
        if (other.Keys.FirstOrDefault(k => !NutrientCatalog.IsOther(k)) is { } unknown)
            throw new InvalidNutritionException(NutrientCatalog.Find(unknown) is null
                ? $"'{unknown}' isn't a nutrient Bloom knows."
                : $"'{unknown}' has its own field, not part of the other nutrients.");
        if (other.Values.Any(v => v < 0)) throw new InvalidNutritionException("Nutrients can't be negative.");
        if (other.Values.Any(v => v >= Domain.Nutrition.ValueObjects.Nutrients.MaxOther))
            throw new InvalidNutritionException("That's more than one entry can hold.");
        var n = Domain.Nutrition.ValueObjects.Nutrients.Create(d.Kcal, d.ProteinG, d.CarbsG, d.FatG, d.FibreG, other);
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

    /// <summary>A food's picture: one emoji, or none. Letters and digits aren't a picture.</summary>
    public static string? Icon(string? icon)
    {
        if (string.IsNullOrWhiteSpace(icon)) return null;
        var trimmed = icon.Trim();
        if (trimmed.Length > Food.MaxIconLength || trimmed.Any(char.IsAsciiLetterOrDigit))
            throw new InvalidNutritionException("A food's icon is a single emoji.");
        return trimmed;
    }

    /// <summary>EAN-8, UPC-A, EAN-13 or GTIN-14 and the shorter store codes: digits only.</summary>
    public static bool IsBarcode(string? text) =>
        text is { Length: >= 6 and <= 14 } && text.All(char.IsAsciiDigit);

    public static string Barcode(string? barcode)
    {
        var code = barcode?.Trim();
        if (!IsBarcode(code)) throw new InvalidNutritionException("A barcode is 6 to 14 digits.");
        return code!;
    }

    /// <summary>A generic food's dataset code: a lowercase prefix, a colon and its code: digits, or letters and digits for BLS ("usda:173944", "bls:C131000").</summary>
    public static bool IsGenericId(string? text) =>
        text is { Length: <= 32 } && text.IndexOf(':') is > 1 and var colon
                                  && text[..colon].All(char.IsAsciiLetterLower)
                                  && text.Length > colon + 1 && text[(colon + 1)..].All(char.IsAsciiLetterOrDigit);

    /// <summary>Where a food saved from a database comes from, and its id there, checked for that source.</summary>
    public static (FoodSource Source, string ExternalId) DatabaseFood(string? source, string? externalId)
    {
        var id = externalId?.Trim();
        return source?.Trim() switch
        {
            null or "" or nameof(FoodSource.OpenFoodFacts) => (FoodSource.OpenFoodFacts, Barcode(id)),
            nameof(FoodSource.Generic) when IsGenericId(id) => (FoodSource.Generic, id!),
            nameof(FoodSource.Generic) => throw new InvalidNutritionException("A generic food's id looks like \"usda:173944\"."),
            _ => throw new InvalidNutritionException("A food from a database comes from OpenFoodFacts or Generic."),
        };
    }

    /// <summary>The entries of <paramref name="day"/> with these ids, in logging order; all of them when none are given.</summary>
    public static IReadOnlyList<FoodEntry> Picked(FoodDay? day, IReadOnlyList<Guid>? entryIds)
    {
        var entries = day?.Entries ?? [];
        if (entryIds is not { Count: > 0 }) return entries;
        var wanted = entryIds.Select(id => new FoodEntryId(id)).ToHashSet();
        var picked = entries.Where(e => wanted.Contains(e.Id)).ToList();
        if (picked.Count != wanted.Count) throw new InvalidNutritionException("Some of those entries aren't on that day anymore.");
        return picked;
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

/// <summary>One week (Monday to Sunday) of the expenditure chart.</summary>
/// <param name="IntakeKcal">Average of the week's complete food days; null without any.</param>
/// <param name="ExpenditureKcal">Average daily estimate; null before anything was logged.</param>
/// <param name="TrendKg">The weight trend at the week's last weigh-in (or the latest before it).</param>
/// <param name="ImportedKcal">Average of an imported app's (MacroFactor's) daily estimates; null without any.</param>
public sealed record ExpenditureWeekData(
    DateOnly WeekStart, int? IntakeKcal, int CompleteDays, int? ExpenditureKcal, decimal? TrendKg, int? ImportedKcal);

/// <summary>What Bloom thinks you burn a day (#110).</summary>
/// <param name="Quality">How sure: Formula or Imported (not enough data yet: the formula, or where MacroFactor left off), Low, Medium or High.</param>
/// <param name="Reason">Why it isn't using your data (yet), e.g. "needs a week of logging"; null once it is.</param>
/// <param name="Kcal">Null while something is missing and no imported estimate stands in.</param>
/// <param name="FormulaKcal">Resting energy × activity, what it starts from without an imported estimate; null while something is missing.</param>
/// <param name="Missing">What the profile lacks for the formula: "weight", "height", "birthDate".</param>
public sealed record ExpenditureData(
    int? Kcal, string Quality, string? Reason, int? FormulaKcal, IReadOnlyList<ExpenditureWeekData> Weeks, IReadOnlyList<string> Missing);
