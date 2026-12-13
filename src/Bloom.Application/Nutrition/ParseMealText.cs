using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date.</param>
/// <param name="At">The time being logged for, so the amount you usually have then is used.</param>
public sealed record ParseMealTextInput(string Text, DateOnly Today, DateTime? At = null);

/// <param name="Parts">In the order written; empty when the setting is off.</param>
public sealed record ParseMealTextOutput(IReadOnlyList<ParsedPartData> Parts);

/// <param name="Text">The part as written.</param>
/// <param name="Name">The food's name in it, to search for when nothing matched.</param>
/// <param name="Match">What matched (the saved meal's or food's name); null when nothing did.</param>
/// <param name="Items">What goes on the plate: one food, or a saved meal's items.</param>
public sealed record ParsedPartData(string Text, string Name, string? Match, IReadOnlyList<ParsedItemData> Items);

/// <param name="Food">Null for a saved quick add, which only has its name and values.</param>
public sealed record ParsedItemData(
    FoodData? Food, string Name, decimal? Grams, string? ServingName, decimal? ServingCount, NutrientsData? Nutrients = null);

/// <summary>
/// Matches what was typed against your saved meals, then recently logged foods, then your own foods (#135). Nothing is
/// logged: the client puts the result on the plate.
/// </summary>
public class ParseMealText(
    IUnitOfWork uow, ICurrentUser currentUser, IMealTextParser parser,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods) : IUseCase<ParseMealTextInput, ParseMealTextOutput>
{
    public async Task<ParseMealTextOutput> Execute(ParseMealTextInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue || !user.Value.Preferences.NutritionModule || !user.Value.Preferences.DescribeMeal)
            return new ParseMealTextOutput([]);

        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var recent = (await recentFoods.Execute(new GetRecentFoodsInput(input.Today, input.At), ct)).Foods;
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;

        return new ParseMealTextOutput([.. parser.Parse(input.Text).Select(Match)]);

        ParsedPartData Match(MealTextPart part)
        {
            // An amount can't be applied to a whole saved meal, so a meal only matches by its full name.
            if (meals.FirstOrDefault(m => Key(m.Name) == Key(part.Name)) is { } meal)
                return new ParsedPartData(part.Text, part.Name, meal.Name, [.. meal.Items.Select(i => new ParsedItemData(
                    foods.FirstOrDefault(f => f.Id == i.FoodId), i.Name, i.Grams, i.ServingName, i.ServingCount, i.Nutrients))]);

            var food = Best(recent.Select(r => r.Food), part.Name) ?? Best(foods, part.Name);
            if (food is null) return new ParsedPartData(part.Text, part.Name, null, []);
            var (grams, serving, count) = Amount(part, food, recent.FirstOrDefault(r => r.Food.Id == food.Id));
            return new ParsedPartData(part.Text, part.Name, food.Name, [new ParsedItemData(food, food.Name, grams, serving, count)]);
        }
    }

    /// <summary>The same name; otherwise the shortest one that has every word asked for.</summary>
    private static FoodData? Best(IEnumerable<FoodData> foods, string name)
    {
        var key = Key(name);
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 0) return null;
        var list = foods.ToList();
        return list.FirstOrDefault(f => Key(f.Name) == key)
            ?? list.Where(f => words.All(Key(f.Name).Split(' ').Contains)).MinBy(f => f.Name.Length);
    }

    /// <summary>Lower case and singular, so "2 eggs" finds "Egg".</summary>
    private static string Key(string name) => string.Join(' ', name.ToLowerInvariant()
        .Split([' ', ',', '(', ')', '-'], StringSplitOptions.RemoveEmptyEntries)
        .Select(w => w.Length > 3 && w.EndsWith("ies", StringComparison.Ordinal) ? w[..^3] + "y"
            : w.Length > 3 && w.EndsWith("oes", StringComparison.Ordinal) ? w[..^2]
            : w.Length > 2 && w.EndsWith('s') && !w.EndsWith("ss", StringComparison.Ordinal) ? w[..^1]
            : w));

    private static (decimal Grams, string? ServingName, decimal? ServingCount) Amount(MealTextPart part, FoodData food, RecentFoodData? usual)
    {
        if (part.Quantity is not { } quantity)
            return usual is not null ? (usual.Grams, usual.ServingName, usual.ServingCount)
                : food.Servings.Count > 0 ? (food.Servings[0].Grams, food.Servings[0].Name, 1) : (100, null, null);
        if (part.Unit is "g" or "ml") return (quantity, null, null);

        var serving = part.Unit is null
            ? food.Servings.Count > 0 ? food.Servings[0] : null
            : food.Servings.FirstOrDefault(s => s.Name.Contains(part.Unit, StringComparison.OrdinalIgnoreCase))
              ?? (food.Servings.Count > 0 ? food.Servings[0] : null);
        return serving is not null
            ? (quantity * serving.Grams, serving.Name, quantity)
            : (quantity * (usual?.Grams ?? 100), null, null);
    }
}
