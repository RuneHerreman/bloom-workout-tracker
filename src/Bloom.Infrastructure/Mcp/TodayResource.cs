using System.ComponentModel;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Bloom.Application.Health;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Nutrition;
using Bloom.Application.Users;
using Bloom.Application.WorkoutTemplates;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <param name="UpNext">The template to do next, as on the dashboard; null when Training science is off or there are no templates.</param>
/// <param name="Food">Null when Nutrition is off.</param>
/// <param name="Readiness">Null when Health data is off or there is nothing yet.</param>
/// <param name="Water">Null when Nutrition or Water tracking is off.</param>
/// <param name="LastWorkout">Null when nothing is logged.</param>
/// <param name="GoalsDueSoon">Active goals whose deadline is within <see cref="TodayResource.GoalHorizonDays"/> days; null when Goals is off.</param>
public sealed record McpToday(
    DateOnly Date, UpNextData? UpNext, FoodDayResult? Food, ReadinessData? Readiness, WaterDayData? Water,
    WorkoutSummaryData? LastWorkout, IReadOnlyList<GoalData>? GoalsDueSoon);

/// <summary>Where the user stands today, readable before they ask (#307). A driving adapter: it only calls use cases.</summary>
[McpServerResourceType]
public sealed class TodayResource
{
    public const string Uri = "bloom://today";
    public const int GoalHorizonDays = 14;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [McpServerResource(UriTemplate = Uri, Name = "today", MimeType = "application/json"), Description(
        "Today at a glance: the template up next, readiness, food so far against targets, water, the last workout and goals close to their deadline. " +
        "Parts of a module that is switched off are left out.")]
    public static async Task<TextResourceContents> Today(
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> preferences,
        IUseCase<GetFoodDayInput, GetFoodDayOutput> food,
        IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> targets,
        IUseCase<GetWaterDayInput, GetWaterDayOutput> water,
        IUseCase<GetReadinessInput, GetReadinessOutput> readiness,
        IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput> workouts,
        IUseCase<GetGoalsInput, GetGoalsOutput> goals,
        IUseCase<GetUpNextInput, GetUpNextOutput> upNext,
        CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var p = (await preferences.Execute(new GetUserPreferencesInput(), ct)).Preferences;

        FoodDayResult? foodSoFar = null;
        WaterDayData? waterSoFar = null;
        if (p.NutritionModule)
        {
            foodSoFar = new FoodDayResult(
                (await food.Execute(new GetFoodDayInput(today), ct)).Day,
                (await targets.Execute(new GetNutritionTargetsInput(today), ct)).Targets);
            waterSoFar = (await water.Execute(new GetWaterDayInput(today), ct)).Water;
        }

        var ready = p.HealthDataModule ? (await readiness.Execute(new GetReadinessInput(today), ct)).Readiness : null;
        var last = (await workouts.Execute(new ListWorkoutSummariesInput(null, null, null, 1), ct)).Workouts.FirstOrDefault();
        var due = (await goals.Execute(new GetGoalsInput(today), ct)).Goals?
            .Where(g => g.Status == "Active" && g.Deadline is { } d && d <= today.AddDays(GoalHorizonDays))
            .OrderBy(g => g.Deadline).ToList();

        var next = (await upNext.Execute(new GetUpNextInput(), ct)).Next;
        var body = new McpToday(today, next, foodSoFar, ready, waterSoFar, last, due);
        return new TextResourceContents { Uri = Uri, MimeType = "application/json", Text = JsonSerializer.Serialize(body, Json) };
    }
}
