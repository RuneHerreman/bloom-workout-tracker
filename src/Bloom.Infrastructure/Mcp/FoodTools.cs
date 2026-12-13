using System.ComponentModel;
using System.Globalization;
using System.Security.Claims;
using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Auth;
using ModelContextProtocol;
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
        var on = Date(date);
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
        ClaimsPrincipal user,
        IUseCase<LogFoodItemsInput, LogFoodItemsOutput> log,
        FoodItemRequest[] items,
        [Description("When it was eaten, ISO 8601 with the user's UTC offset, such as 2026-12-13T08:30+01:00. Now when left out.")] string? at = null,
        [Description("yyyy-MM-dd; the date of 'at' when left out.")] string? date = null,
        CancellationToken ct = default)
    {
        if (!user.HasClaim(AuthSchemes.ScopeClaim, AccessTokenScopeNames.Write))
            throw new McpException("This access token can only read. Logging needs a token with the write scope.");

        DateTimeOffset? eaten = null;
        if (at is not null)
            eaten = DateTimeOffset.TryParse(at, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed)
                ? parsed
                : throw new McpException("'at' must be an ISO 8601 date and time.");
        var on = date is not null ? Date(date) : DateOnly.FromDateTime((eaten ?? DateTimeOffset.UtcNow).DateTime);

        return log.Execute(new LogFoodItemsInput(items, on, eaten?.UtcDateTime), ct);
    }

    private static DateOnly Date(string value) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : throw new McpException("Dates are yyyy-MM-dd.");
}
