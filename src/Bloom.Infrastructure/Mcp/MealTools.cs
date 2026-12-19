using System.ComponentModel;
using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// MCP tools to build saved meals and recipes by talking, fit, scale and swap them, and log them on chosen days (#290).
/// No meal plan is stored: a 'plan' is logging saved meals on days. Driving adapters: they only call use cases.
/// </summary>
[McpServerToolType]
public sealed class MealTools
{
    private const string Unclear = " When a name is unclear nothing changes and the candidates come back: ask which and use its id.";
    private const string Which = "The saved meal or recipe: its id (savedMealId or foodId from search_my_foods) or its name.";

    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    [McpServerTool(Name = "save_recipe"), Description(
        "Save a recipe from the user's foods ('overnight oats: 80 g oats, 250 ml milk, a scoop of whey, makes 4'): each ingredient a foodId or name, " +
        "with grams or a portion of the food (servingName such as 'scoop'); grams default to what the user had last time. Convert ml to grams. " +
        "Gives the recipe and its values per serving. With recipeId it replaces what that recipe is made of." + Unclear)]
    public static Task<SaveRecipeOutput> SaveRecipe(
        IUseCase<SaveRecipeInput, SaveRecipeOutput> save,
        string name,
        IngredientRequest[] ingredients,
        [Description("How many servings it makes.")] int? servings = null,
        [Description("The weight once made, when it differs from the ingredients together.")] decimal? cookedGrams = null,
        string? description = null,
        string[]? steps = null,
        [Description("An existing recipe to change instead of saving a new one.")] Guid? recipeId = null,
        CancellationToken ct = default) =>
        save.Execute(new SaveRecipeInput(name, ingredients, Today, servings, cookedGrams, description, steps, recipeId), ct);

    [McpServerTool(Name = "save_meal"), Description(
        "Save a meal (foods eaten together, logged in one go) from the user's foods: each a foodId or name with grams or a portion; " +
        "grams default to what the user had last time. With mealId it replaces what that saved meal holds." + Unclear)]
    public static Task<SaveMealOutput> SaveMeal(
        IUseCase<SaveMealInput, SaveMealOutput> save,
        string name,
        IngredientRequest[] items,
        string? description = null,
        [Description("An existing saved meal to change instead of saving a new one.")] Guid? mealId = null,
        CancellationToken ct = default) =>
        save.Execute(new SaveMealInput(name, items, Today, description, mealId), ct);

    [McpServerTool(Name = "scale_meal"), Description(
        "Make more or less of a saved meal or recipe and save it: a factor multiplies every amount; for a recipe, servings ('for 2 instead of 4') " +
        "scales the ingredients so each serving stays the same. Food already logged keeps its values." + Unclear)]
    public static Task<ScaleMealOutput> Scale(
        IUseCase<ScaleMealInput, ScaleMealOutput> scale,
        [Description(Which)] string meal,
        [Description("What every amount is multiplied by, such as 0.5.")] decimal? factor = null,
        [Description("Of a recipe: the number of servings it should make.")] int? servings = null,
        CancellationToken ct = default)
    {
        var (id, name) = IdOrName(meal);
        return scale.Execute(new ScaleMealInput(id, name, factor, servings), ct);
    }

    [McpServerTool(Name = "swap_ingredient"), Description(
        "Swap one food of a saved meal or recipe for another of the user's ('swap the rice for potatoes, keep the protein') and save it: the new food " +
        "comes in at the same kcal (unless grams are given), then the ingredient richest in the kept macro makes up the difference. " +
        "Says what changed, line by line, and the difference in kcal and macros. Food already logged keeps its values." + Unclear)]
    public static Task<SwapIngredientOutput> Swap(
        IUseCase<SwapIngredientInput, SwapIngredientOutput> swap,
        [Description(Which)] string meal,
        [Description("The food to take out: its name or foodId as it is in the meal.")] string remove,
        [Description("The food to put in, a foodId or name; grams only to fix the amount.")] IngredientRequest add,
        [Description("Kcal, Protein, Carbs or Fat: what stays the same.")] string keep = "Protein",
        CancellationToken ct = default)
    {
        var (id, name) = IdOrName(meal);
        return swap.Execute(new SwapIngredientInput(remove, add, id, name, keep), ct);
    }

    [McpServerTool(Name = "fit_meal", ReadOnly = true), Description(
        "Propose amounts of the user's own foods that land on macros: give the foods (foodIds or names, from search_my_foods; grams only where to start) " +
        "and/or a saved meal or recipe whose foods to use, and the kcal and macros to hit; without figures, what is left of the day's targets. " +
        "Gives the amounts, the totals and how far each macro is off. Saves nothing: when the user agrees, save it with save_meal or save_recipe." + Unclear)]
    public static Task<FitMealOutput> Fit(
        IUseCase<FitMealInput, FitMealOutput> fit,
        IngredientRequest[]? foods = null,
        [Description(Which + " Its foods are fitted too.")] string? meal = null,
        decimal? kcal = null,
        decimal? proteinG = null,
        decimal? carbsG = null,
        decimal? fatG = null,
        [Description("yyyy-MM-dd, the user's local date; today when left out.")] string? date = null,
        CancellationToken ct = default)
    {
        var (id, name) = meal is null ? (null, null) : IdOrName(meal);
        return fit.Execute(new FitMealInput(McpArguments.OptionalDate(date) ?? Today, foods, id, name, kcal, proteinG, carbsG, fatG), ct);
    }

    [McpServerTool(Name = "log_meal"), Description(
        "Log a saved meal or recipe on one or more days ('the oats on Monday and Wednesday'), with the foods' values as they are now. " +
        "A recipe is logged by the serving (1 unless said) or by grams." + Unclear)]
    public static Task<LogMealOnDaysOutput> LogMeal(
        IUseCase<LogMealOnDaysInput, LogMealOnDaysOutput> log,
        [Description(Which)] string meal,
        [Description("The days, yyyy-MM-dd.")] string[] dates,
        [Description("The time of day it is eaten, HH:mm, local; left out, as a new entry is timed.")] string? time = null,
        [Description("The user's UTC offset, such as +01:00, for the time.")] string? utcOffset = null,
        [Description("Of a recipe: how many servings.")] decimal? servings = null,
        [Description("Of a recipe: how many grams, instead of servings.")] decimal? grams = null,
        CancellationToken ct = default)
    {
        var (id, name) = IdOrName(meal);
        var at = time is null ? (TimeOnly?)null
            : TimeOnly.TryParseExact(time, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var t) ? t
            : throw new McpException("'time' is HH:mm.");
        var offset = utcOffset is null ? (TimeSpan?)null
            : TimeSpan.TryParseExact(utcOffset.TrimStart('+', '-'), @"hh\:mm", CultureInfo.InvariantCulture, out var o) ? (utcOffset.StartsWith('-') ? o.Negate() : o)
            : throw new McpException("'utcOffset' is like +01:00.");
        return log.Execute(new LogMealOnDaysInput([.. dates.Select(McpArguments.Date)], id, name, at, offset, servings, grams), ct);
    }

    private static (Guid? Id, string? Name) IdOrName(string value) => Guid.TryParse(value, out var id) ? (id, null) : (null, value);
}
