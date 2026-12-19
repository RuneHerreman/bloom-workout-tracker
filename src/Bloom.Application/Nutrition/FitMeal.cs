using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Fits foods of yours to macros: <paramref name="Items"/> (grams are only where to start) and/or the foods of a saved
/// meal or recipe (<paramref name="MealId"/> or <paramref name="MealName"/>).
/// </summary>
/// <param name="Date">The user's date: without figures, what is left of that day's targets is fitted.</param>
public sealed record FitMealInput(
    DateOnly Date, IReadOnlyList<IngredientRequest>? Items = null, Guid? MealId = null, string? MealName = null,
    decimal? Kcal = null, decimal? ProteinG = null, decimal? CarbsG = null, decimal? FatG = null);

public sealed record FittedFoodData(Guid FoodId, string Name, decimal Grams);

/// <param name="Foods">The amounts proposed; a food fitted to 0 g is left out and named in <paramref name="LeftOut"/>.</param>
/// <param name="Target">What was fitted to; a macro that didn't count is 0.</param>
/// <param name="OffPercent">How far each counted macro lands from the target, in percent.</param>
/// <param name="Unclear">Set when a name was unclear; then nothing was fitted.</param>
public sealed record FitMealOutput(
    IReadOnlyList<FittedFoodData> Foods, IReadOnlyList<string> LeftOut, NutrientsData? Totals, NutrientsData? Target,
    IReadOnlyDictionary<string, decimal> OffPercent, IReadOnlyList<UnclearItemData> Unclear);

/// <summary>
/// Proposes amounts of your own foods that land on given macros or what is left of today (#290), the maths in
/// <see cref="MealTuning.Fit"/>. Saves nothing: the proposal is saved with save_meal or save_recipe once the user says so.
/// </summary>
public class FitMeal(
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<GetFoodDayInput, GetFoodDayOutput> foodDay,
    IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> targets) : IUseCase<FitMealInput, FitMealOutput>
{
    public const int MaxFoods = 12;
    private const decimal Start = 100;

    public async Task<FitMealOutput> Execute(FitMealInput input, CancellationToken ct = default)
    {
        var target = await Target(input, ct);
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var picked = new List<(FoodData Food, double Grams)>();

        if (input.MealId is not null || input.MealName is not null)
        {
            var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
            var (meal, unclear) = MealParts.Pick(input.MealId, input.MealName, meals, foods);
            if (meal is null) return Unclear([unclear!]);
            var byId = foods.ToDictionary(f => f.Id);
            picked.AddRange(MealParts.Lines(meal, foods)
                .Where(l => l.Editable && l.FoodId is { } id && byId.ContainsKey(id))
                .Select(l => (byId[l.FoodId!.Value], l.Grams)));
        }

        if (input.Items is { Count: > 0 } items)
        {
            var usual = (await recentFoods.Execute(new GetRecentFoodsInput(input.Date), ct)).Foods.ToDictionary(r => r.Food.Id, r => r.Grams);
            // Grams are only where the fit starts, so a food never had starts at 100 g.
            var start = foods.ToDictionary(f => f.Id, f => usual.TryGetValue(f.Id, out var g) ? g : Start);
            var (found, unclear) = FoodNames.Ingredients(items, foods, start, recipes: true);
            if (unclear.Count > 0) return Unclear(unclear);
            picked.AddRange(found.Select(f => (f.Food, (double)f.Grams)));
        }

        if (picked.Count == 0) throw new InvalidNutritionException("Name foods of the user's, or a saved meal or recipe, to fit.");
        if (picked.Count > MaxFoods) throw new InvalidNutritionException($"Fit at most {MaxFoods} foods at a time.");

        var per100 = picked.Select(p => Macros.Of(p.Food.Per100G, 100)).ToList();
        var grams = MealTuning.Fit(per100, [.. picked.Select(p => p.Grams)], target);
        var totals = MealTuning.Total(per100, grams);
        var kept = picked.Zip(grams).Where(p => p.Second > 0).ToList();

        return new FitMealOutput(
            [.. kept.Select(p => new FittedFoodData(p.First.Food.Id, p.First.Food.Name, (decimal)p.Second))],
            [.. picked.Zip(grams).Where(p => p.Second == 0).Select(p => p.First.Food.Name)],
            MealParts.Totals(per100.Zip(grams)),
            new NutrientsData(Value(target.Kcal), Value(target.Protein), Value(target.Carbs), Value(target.Fat)),
            MealTuning.Off(totals, target).ToDictionary(o => o.Key.ToString(), o => Math.Round((decimal)o.Value * 100, 1)),
            []);
    }

    private static decimal Value(double? v) => v is { } x ? MealParts.Round(x) : 0;

    private static FitMealOutput Unclear(IReadOnlyList<UnclearItemData> unclear) => new([], [], null, null, new Dictionary<string, decimal>(), unclear);

    /// <summary>The figures given, else what the day's targets still leave.</summary>
    private async Task<MacroTarget> Target(FitMealInput input, CancellationToken ct)
    {
        if (new[] { input.Kcal, input.ProteinG, input.CarbsG, input.FatG }.Any(v => v is < 0 or > 10_000))
            throw new InvalidNutritionException("Each figure is between 0 and 10 000.");
        if (input.Kcal is not null || input.ProteinG is not null || input.CarbsG is not null || input.FatG is not null)
            return new MacroTarget((double?)input.Kcal, (double?)input.ProteinG, (double?)input.CarbsG, (double?)input.FatG);

        var day = (await targets.Execute(new GetNutritionTargetsInput(input.Date), ct)).Targets
            ?? throw new InvalidNutritionException("There are no targets to fit; give the kcal and macros.");
        var eaten = (await foodDay.Execute(new GetFoodDayInput(input.Date), ct)).Day.Totals;
        var kcal = day.Kcal - (double)eaten.Kcal;
        if (kcal <= 0) throw new InvalidNutritionException("Nothing is left of the day's kcal; give the kcal and macros to fit.");
        return new MacroTarget(kcal, Math.Max(0, day.ProteinG - (double)eaten.ProteinG),
            Math.Max(0, day.CarbsG - (double)eaten.CarbsG), Math.Max(0, day.FatG - (double)eaten.FatG));
    }
}
