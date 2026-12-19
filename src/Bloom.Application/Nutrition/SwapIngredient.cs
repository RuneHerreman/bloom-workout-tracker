using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>Swaps one food of a saved meal or recipe (by <paramref name="Id"/> or <paramref name="Name"/>) for another of yours.</summary>
/// <param name="Remove">The food to take out: its name or food id, as it is in the meal.</param>
/// <param name="Add">The food to put in; its grams are worked out unless given.</param>
/// <param name="Keep">Kcal, Protein, Carbs or Fat: what stays the same.</param>
public sealed record SwapIngredientInput(
    string Remove, IngredientRequest Add, Guid? Id = null, string? Name = null, string Keep = "Protein");

/// <param name="Changes">What changed, line by line ('Rice 200 g → Potatoes 340 g').</param>
public sealed record SwapIngredientOutput(
    SavedMealData? Meal, FoodData? Recipe, NutrientsData? Before, NutrientsData? After, NutrientsData? Difference,
    IReadOnlyList<string> Changes, IReadOnlyList<UnclearItemData> Unclear);

/// <summary>
/// Swaps an ingredient while keeping a macro (#290), the maths in <see cref="MealTuning.Swap"/>, saved through the
/// recipe and saved-meal use cases. Anything unclear changes nothing. Entries already logged keep their values.
/// </summary>
public class SwapIngredient(
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<UpdateRecipeInput, UpdateRecipeOutput> updateRecipe,
    IUseCase<UpdateSavedMealInput, UpdateSavedMealOutput> updateMeal) : IUseCase<SwapIngredientInput, SwapIngredientOutput>
{
    public async Task<SwapIngredientOutput> Execute(SwapIngredientInput input, CancellationToken ct = default)
    {
        if (!Enum.TryParse<KeptMacro>(input.Keep, ignoreCase: true, out var keep) || !Enum.IsDefined(keep))
            throw new InvalidNutritionException("Keep is Kcal, Protein, Carbs or Fat.");
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var (picked, unclearMeal) = MealParts.Pick(input.Id, input.Name, meals, foods);
        if (picked is null) return Unclear(unclearMeal!);

        var lines = MealParts.Lines(picked, foods);
        var inMeal = FoodNames.Match(
            lines.Where(l => l.Editable).Select(l => new FoodCandidateData(l.FoodId, null, l.Name, null)),
            Guid.TryParse(input.Remove, out var removeId) ? removeId : null, input.Remove);
        if (inMeal.Count != 1) return Unclear(FoodNames.Unclear(input.Remove, inMeal));
        var removed = lines.First(l => l.Editable && l.FoodId == inMeal[0].FoodId);

        var candidates = FoodNames.Match(
            foods.Where(f => picked.Recipe is null || f.Recipe is null).Select(FoodNames.Candidate), input.Add.FoodId, input.Add.Name);
        if (candidates.Count != 1) return Unclear(FoodNames.Unclear(input.Add.Name ?? input.Add.FoodId?.ToString() ?? "food", candidates));
        var added = foods.First(f => f.Id == candidates[0].FoodId);
        var addedGrams = input.Add.Grams ?? (input.Add.ServingName is { } portion
            ? added.Servings.FirstOrDefault(s => string.Equals(s.Name, portion.Trim(), StringComparison.OrdinalIgnoreCase))?.Grams * (input.Add.ServingCount ?? 1)
                ?? throw new InvalidNutritionException($"{added.Name} has no portion called '{portion}'; say how many grams.")
            : null);

        var editable = lines.Where(l => l.Editable).ToList();
        var index = editable.IndexOf(removed);
        var per100 = editable.Select(l => l.Per100G).ToList();
        var grams = MealTuning.Swap(per100, [.. editable.Select(l => l.Grams)], index, Macros.Of(added.Per100G, 100), (double?)addedGrams, keep);
        var newPer100 = per100.Select((p, i) => i == index ? Macros.Of(added.Per100G, 100) : p).ToList();

        var before = MealParts.Totals(editable.Select(l => (l.Per100G, l.Grams)));
        var after = MealParts.Totals(newPer100.Zip(grams));
        var changes = editable.Select((l, i) => i == index
                ? string.Create(CultureInfo.InvariantCulture, $"{l.Name} {l.Grams:0.#} g → {added.Name} {grams[i]:0.#} g")
                : Math.Abs(grams[i] - l.Grams) >= 0.5 ? string.Create(CultureInfo.InvariantCulture, $"{l.Name} {l.Grams:0.#} g → {grams[i]:0.#} g") : null)
            .OfType<string>().ToList();
        var difference = new NutrientsData(after.Kcal - before.Kcal, after.ProteinG - before.ProteinG, after.CarbsG - before.CarbsG, after.FatG - before.FatG);

        decimal NewGrams(MealLine l) => (decimal)grams[editable.IndexOf(l)];
        Guid NewFood(MealLine l) => l == removed ? added.Id : l.FoodId!.Value;
        (string?, decimal?) Portion(MealLine l) => l == removed
            ? (input.Add.Grams is null ? input.Add.ServingName : null, input.Add.Grams is null && input.Add.ServingName is not null ? input.Add.ServingCount ?? 1 : null)
            : NewGrams(l) == (decimal)Math.Round(l.Grams) ? (l.ServingName, l.ServingCount) : (null, null);

        if (picked.Recipe is { Recipe: { } recipe } food)
        {
            var ingredients = lines.Select(l => new RecipeIngredientInput(NewFood(l), NewGrams(l), Portion(l).Item1, Portion(l).Item2));
            // The cooked weight goes with the raw weight: more potatoes than rice weigh more once made.
            var cooked = recipe.CookedGrams is { } c ? Math.Round(c * (decimal)(grams.Sum() / editable.Sum(l => l.Grams)), 1) : (decimal?)null;
            var saved = (await updateRecipe.Execute(MealParts.Recipe(food, ingredients, cooked, recipe.Servings), ct)).Food;
            return new SwapIngredientOutput(null, saved, before, after, difference, changes, []);
        }

        var meal = (await updateMeal.Execute(MealParts.Meal(picked.Meal!, lines.Select(l => l.Editable
            ? new SavedMealLine(NewFood(l), NewGrams(l), Portion(l).Item1, Portion(l).Item2)
            : new SavedMealLine(Keep: l.Place))), ct)).Meal;
        return new SwapIngredientOutput(meal, null, before, after, difference, changes, []);
    }

    private static SwapIngredientOutput Unclear(UnclearItemData unclear) => new(null, null, null, null, null, [], [unclear]);
}
