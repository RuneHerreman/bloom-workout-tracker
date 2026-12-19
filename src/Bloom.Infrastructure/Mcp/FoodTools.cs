using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

public sealed record FoodDayResult(FoodDayData Day, NutritionTargetsData? Targets);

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
}
