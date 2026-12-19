using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

public sealed record FoodDayResult(FoodDayData Day, NutritionTargetsData? Targets);

public sealed record PlateItem(Guid FoodId, decimal Grams);

public sealed record MealSuggestionsResult(
    NextMealData? Plan, SuggestNextMealOutput Suggestions, IReadOnlyList<UsualMealData> Usual, IReadOnlyList<GoesWithData> GoesWith);

public sealed record NutrientsResult(
    NutrientSummaryData Summary, NutrientTargetsData? Targets, decimal? ProteinGramsPerKgThisWeek);

public sealed record SavedDatabaseFoodResult(FoodData Food, bool Created);

/// <summary>MCP tools to read and log food (#132). A driving adapter like a controller: it only calls use cases.</summary>
[McpServerToolType]
public sealed class FoodTools
{
    [McpServerTool(Name = "get_food_day", ReadOnly = true), Description("What was eaten on a day: entries, totals and targets.")]
    public static async Task<FoodDayResult> GetDay(
        IUseCase<GetFoodDayInput, GetFoodDayOutput> day,
        IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> targets,
        [Description("yyyy-MM-dd, the user's local date.")] string date,
        CancellationToken ct)
    {
        var on = McpArguments.Date(date);
        return new FoodDayResult(
            (await day.Execute(new GetFoodDayInput(on), ct)).Day,
            (await targets.Execute(new GetNutritionTargetsInput(on), ct)).Targets);
    }

    [McpServerTool(Name = "search_my_foods", ReadOnly = true), Description("Find the user's saved meals and foods by name, with their usual amount.")]
    public static Task<SearchMyFoodsOutput> Search(
        IUseCase<SearchMyFoodsInput, SearchMyFoodsOutput> search,
        string query,
        CancellationToken ct) =>
        search.Execute(new SearchMyFoodsInput(query, DateOnly.FromDateTime(DateTime.UtcNow)), ct);

    [McpServerTool(Name = "log_food"), Description(
        "Log food. Each item is a foodId or savedMealId (from search_my_foods), a name, or a quick add (name with kcal and macros). " +
        "Grams default to what the user had last time. When a name is unclear nothing is logged and the candidates come back.")]
    public static Task<LogFoodItemsOutput> Log(
        IUseCase<LogFoodItemsInput, LogFoodItemsOutput> log,
        FoodItemRequest[] items,
        [Description("When it was eaten, ISO 8601 with the user's UTC offset, such as 2026-12-13T08:30+01:00. Now when left out.")] string? at = null,
        [Description("yyyy-MM-dd; the date of 'at' when left out.")] string? date = null,
        CancellationToken ct = default)
    {
        var eaten = McpArguments.Moment(at);
        var on = date is not null ? McpArguments.Date(date) : DateOnly.FromDateTime((eaten ?? DateTimeOffset.UtcNow).DateTime);

        return log.Execute(new LogFoodItemsInput(items, on, eaten?.UtcDateTime), ct);
    }

    [McpServerTool(Name = "what_if", ReadOnly = true), Description(
        "Where will weight be if the user eats a steady number of kcal a day for some weeks, optionally with more or fewer training sessions? " +
        "Gives weight per week with a range, the expenditure used (measured, or the formula when the estimate is off) and what changed sessions burn. " +
        "Changes nothing: it does not set targets.")]
    public static Task<ProjectWeightOutput> WhatIf(
        IUseCase<ProjectWeightInput, ProjectWeightOutput> project,
        [Description("Daily intake in kcal.")] int intakeKcal,
        [Description("How many weeks ahead (1-52).")] int weeks = 8,
        [Description("More or fewer sessions a week than now, such as [{kind: 'Running', sessionsPerWeek: 2}]; a negative number is fewer.")] TrainingChange[]? training = null,
        CancellationToken ct = default) =>
        project.Execute(new ProjectWeightInput(DateOnly.FromDateTime(DateTime.UtcNow), intakeKcal, weeks, training), ct);

    [McpServerTool(Name = "log_water", Destructive = true, Idempotent = true), Description(
        "Set the water drunk on a day, in millilitres. A day has one total, so this replaces the number: add to what get_food_day or the last answer said.")]
    public static Task<SetWaterDayOutput> Water(
        IUseCase<SetWaterDayInput, SetWaterDayOutput> water,
        [Description("The day's total in millilitres.")] int ml,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        CancellationToken ct = default) =>
        water.Execute(new SetWaterDayInput(McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(DateTime.UtcNow), ml), ct);

    [McpServerTool(Name = "describe_meal", ReadOnly = true), Description(
        "Turn what the user ate, in their own words ('big bowl of oats with a banana and a scoop of whey'), into matched entries with amounts: " +
        "their own foods first, then generic foods. Logs nothing: show the result, then log what the user confirms with log_food (by foodId, or by saving a generic food first). " +
        "Empty when Describe a meal is off in Bloom's settings.")]
    public static Task<ParseMealTextOutput> Describe(
        IUseCase<ParseMealTextInput, ParseMealTextOutput> parse,
        [Description("What was eaten, in the user's words.")] string text,
        [Description("The user's local date, yyyy-MM-dd; today when left out.")] string? date = null,
        [Description("When it was eaten, ISO 8601 with the user's UTC offset; the usual amount around that time is used. Now when left out.")] string? at = null,
        [Description("The language the text is in: nl, fr, de or en.")] string? language = null,
        CancellationToken ct = default)
    {
        var eaten = McpArguments.Moment(at);
        var on = McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime((eaten ?? DateTimeOffset.UtcNow).DateTime);
        return parse.Execute(new ParseMealTextInput(text, on, eaten?.UtcDateTime, language), ct);
    }

    [McpServerTool(Name = "copy_food"), Description(
        "Copy food entries from one day to another ('same as yesterday'): the whole day, one meal (the entries between two times, or by entry id from get_food_day) " +
        "keeping their time of day. Copying onto a day adds to it.")]
    public static async Task<CopyFoodEntriesOutput> Copy(
        IUseCase<CopyFoodEntriesInput, CopyFoodEntriesOutput> copy,
        IUseCase<GetFoodDayInput, GetFoodDayOutput> day,
        [Description("yyyy-MM-dd, the day to copy from.")] string fromDate,
        [Description("yyyy-MM-dd, the day to copy to; today when left out.")] string? toDate = null,
        [Description("Only entries eaten from this moment (ISO 8601 with the user's UTC offset), to pick one meal such as breakfast.")] string? from = null,
        [Description("Only entries eaten before this moment (ISO 8601 with the user's UTC offset).")] string? until = null,
        [Description("Only these entries, by id.")] Guid[]? entryIds = null,
        CancellationToken ct = default)
    {
        var source = McpArguments.Date(fromDate);
        var start = McpArguments.Moment(from)?.UtcDateTime;
        var end = McpArguments.Moment(until)?.UtcDateTime;
        var ids = entryIds;
        if (start is not null || end is not null)
        {
            var entries = (await day.Execute(new GetFoodDayInput(source), ct)).Day.Entries
                .Where(e => (entryIds is null || entryIds.Length == 0 || entryIds.Contains(e.Id))
                    && (start is null || e.LoggedAt >= start) && (end is null || e.LoggedAt < end));
            ids = [.. entries.Select(e => e.Id)];
            if (ids.Length == 0) throw new McpException("No entries were eaten in that window on that day.");
        }

        return await copy.Execute(new CopyFoodEntriesInput(source, McpArguments.OptionalDate(toDate) ?? DateOnly.FromDateTime(DateTime.UtcNow), ids), ct);
    }

    [McpServerTool(Name = "complete_plate", ReadOnly = true), Description(
        "What to add to a plate to reach the targets: from the foods on it (foodId from search_my_foods) it offers up to three foods of the user's, with amounts, " +
        "that close what the next meal still lacks. Changes nothing; log what the user picks with log_food. Empty when Food suggestions is off.")]
    public static Task<CompletePlateOutput> Complete(
        IUseCase<CompletePlateInput, CompletePlateOutput> complete,
        [Description("What is on the plate so far.")] PlateItem[] plate,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        [Description("The time of the meal, ISO 8601 with the user's UTC offset. Now when left out.")] string? at = null,
        CancellationToken ct = default)
    {
        var moment = McpArguments.Moment(at) ?? DateTimeOffset.UtcNow;
        var on = McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(moment.DateTime);
        return complete.Execute(new CompletePlateInput(on, moment, [.. plate.Select(p => new PlateFood(p.FoodId, p.Grams))]), ct);
    }

    [McpServerTool(Name = "suggest_meal", ReadOnly = true), Description(
        "What the next meal can be: what it can hold, meals of the user's own (usual, saved, recipes) scaled to fit, and the meals they keep repeating around now. " +
        "Give foodIds to also see what the user usually eats with those foods. Changes nothing.")]
    public static async Task<MealSuggestionsResult> Suggest(
        IUseCase<GetNextMealInput, GetNextMealOutput> next,
        IUseCase<SuggestNextMealInput, SuggestNextMealOutput> suggest,
        IUseCase<GetUsualMealsInput, GetUsualMealsOutput> usual,
        IUseCase<GetFoodsGoingWithInput, GetFoodsGoingWithOutput> goingWith,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        [Description("The time of the meal, ISO 8601 with the user's UTC offset. Now when left out.")] string? at = null,
        [Description("Foods already chosen (foodId from search_my_foods).")] Guid[]? foodIds = null,
        CancellationToken ct = default)
    {
        var moment = McpArguments.Moment(at) ?? DateTimeOffset.UtcNow;
        var on = McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(moment.DateTime);
        return new MealSuggestionsResult(
            (await next.Execute(new GetNextMealInput(on, moment), ct)).Plan,
            await suggest.Execute(new SuggestNextMealInput(on, moment), ct),
            (await usual.Execute(new GetUsualMealsInput(moment), ct)).Meals,
            foodIds is { Length: > 0 } ? (await goingWith.Execute(new GetFoodsGoingWithInput(foodIds, on), ct)).Foods : []);
    }

    [McpServerTool(Name = "close_food_day", Idempotent = true), Description(
        "Say whether a day's food log is complete. Complete (the default) means everything eaten is logged, so the expenditure estimate learns from the day; " +
        "an empty day marked complete is a fasting day. Incomplete takes it out again.")]
    public static Task<SetFoodDayStatusOutput> Close(
        IUseCase<SetFoodDayStatusInput, SetFoodDayStatusOutput> status,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        [Description("Complete or Incomplete.")] string state = "Complete",
        CancellationToken ct = default) =>
        status.Execute(new SetFoodDayStatusInput(McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(DateTime.UtcNow), state), ct);

    [McpServerTool(Name = "get_nutrients", ReadOnly = true), Description(
        "Every nutrient (vitamins, minerals, fibre...) on an average logged day of a period, with how much of it the logged foods know, " +
        "against the user's nutrient targets, and this week's protein in g per kg.")]
    public static async Task<NutrientsResult> Nutrients(
        IUseCase<GetNutrientSummaryInput, NutrientSummaryData> summary,
        IUseCase<GetNutrientTargetsInput, GetNutrientTargetsOutput> targets,
        IUseCase<GetWeeklyProteinInput, GetWeeklyProteinOutput> protein,
        [Description("yyyy-MM-dd; 7 days before 'to' when left out.")] string? from = null,
        [Description("yyyy-MM-dd; today when left out.")] string? to = null,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, 7, GetNutrientSummary.MaxDays);
        return new NutrientsResult(
            await summary.Execute(new GetNutrientSummaryInput(start, end), ct),
            (await targets.Execute(new GetNutrientTargetsInput(end), ct)).Targets,
            (await protein.Execute(new GetWeeklyProteinInput(end), ct)).GramsPerKg);
    }

    [McpServerTool(Name = "search_food_database", ReadOnly = true), Description(
        "Search the user's foods and the public food databases (generic foods, Open Food Facts) by name or brand, or by barcode (6 to 14 digits). " +
        "'foods' are already the user's: log them with log_food by foodId. 'products' are not saved yet: save one with save_database_food, then log it.")]
    public static Task<SearchFoodsOutput> SearchDatabase(
        IUseCase<SearchFoodsInput, SearchFoodsOutput> search,
        [Description("A name, a brand or a barcode.")] string query,
        [Description("The language of the query: nl, fr, de or en.")] string? language = null,
        CancellationToken ct = default) =>
        search.Execute(new SearchFoodsInput(query, language), ct);

    [McpServerTool(Name = "save_database_food"), Description(
        "Save a product found by search_food_database as one of the user's foods (once: saving it again returns the same food), so it can be logged by foodId. " +
        "Give the same query as the search and the product's externalId.")]
    public static async Task<SavedDatabaseFoodResult> SaveProduct(
        IUseCase<SearchFoodsInput, SearchFoodsOutput> search,
        IUseCase<SaveDatabaseFoodInput, SaveDatabaseFoodOutput> save,
        [Description("The query of the search.")] string query,
        [Description("The externalId of the product in 'products'.")] string externalId,
        CancellationToken ct = default)
    {
        var found = await search.Execute(new SearchFoodsInput(query), ct);
        if (found.Foods.FirstOrDefault(f => f.ExternalId == externalId) is { } own) return new SavedDatabaseFoodResult(own, false);
        var product = found.Products.FirstOrDefault(p => p.ExternalId == externalId)
            ?? throw new McpException("That product is not in the results of this query. Search again and use an externalId from 'products'.");
        if (!product.Complete)
            throw new McpException("This product lacks calories or macros in the database, so it can't be saved as it is. Log it as a quick add with log_food instead.");
        var per100 = product.Per100G;
        var saved = await save.Execute(new SaveDatabaseFoodInput(
            product.ExternalId, product.Name, product.Brand, new NutrientsData(per100.Kcal ?? 0, per100.ProteinG ?? 0, per100.CarbsG ?? 0, per100.FatG ?? 0, per100.FibreG, per100.Other), product.Servings, product.Source), ct);
        return new SavedDatabaseFoodResult(saved.Food, saved.Created);
    }
}
