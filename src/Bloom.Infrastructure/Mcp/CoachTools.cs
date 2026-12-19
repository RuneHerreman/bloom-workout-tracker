using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.Goals;
using Bloom.Application.Insights;
using Bloom.Application.Predictions;
using Bloom.Application.Programs;
using Bloom.Application.Reviews;
using Bloom.Application.TrainingLoad;
using Bloom.Application.WorkoutTemplates;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// Read-only MCP tools for coaching: goals, load, predictions, insights, templates and programs (#287). Each follows the
/// module it shows (<see cref="BloomMcp"/>). Tools only call use cases.
/// </summary>
[McpServerToolType]
public sealed class CoachTools
{
    [McpServerTool(Name = "get_goals", ReadOnly = true), Description("The user's goals with their progress, worked out from what is logged.")]
    public static Task<GetGoalsOutput> Goals(IUseCase<GetGoalsInput, GetGoalsOutput> goals, CancellationToken ct) =>
        goals.Execute(new GetGoalsInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct);

    [McpServerTool(Name = "get_training_load", ReadOnly = true), Description(
        "Training load: fitness, fatigue and form per day (TRIMP based). The last 90 days unless a range is given.")]
    public static Task<GetTrainingLoadOutput> Load(
        IUseCase<GetTrainingLoadInput, GetTrainingLoadOutput> load,
        [Description("First day, yyyy-MM-dd.")] string? from = null,
        [Description("Last day, yyyy-MM-dd; today when left out.")] string? to = null,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, defaultDays: 90, maxDays: 366);
        return load.Execute(new GetTrainingLoadInput(start, end), ct);
    }

    [McpServerTool(Name = "get_year_in_review", ReadOnly = true), Description("A year of training next to the year before.")]
    public static Task<GetYearInReviewOutput> Year(
        IUseCase<GetYearInReviewInput, GetYearInReviewOutput> review,
        [Description("The year, such as 2026; this year when left out.")] int? year = null,
        CancellationToken ct = default) =>
        review.Execute(new GetYearInReviewInput(year ?? DateTime.UtcNow.Year), ct);

    [McpServerTool(Name = "get_insights", ReadOnly = true), Description(
        "The insight engine's overview: what goes together with the user's performance, with training, body and cardio at a glance.")]
    public static Task<GetInsightsOverviewOutput> Insights(IUseCase<GetInsightsOverviewInput, GetInsightsOverviewOutput> overview, CancellationToken ct) =>
        overview.Execute(new GetInsightsOverviewInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct);

    [McpServerTool(Name = "predict_lift", ReadOnly = true), Description(
        "Where a lift is heading: the estimated one rep max trend projected forward. When the name is unclear the candidates come back.")]
    public static async Task<GetLiftPredictionOutput> Lift(
        IUseCase<GetLiftPredictionInput, GetLiftPredictionOutput> predict,
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog,
        [Description("The exercise's name, for example 'Bench Press'.")] string exercise,
        CancellationToken ct)
    {
        var found = (await catalog.Execute(new SearchExerciseCatalogInput(exercise, null, null), ct)).Exercises;
        var exact = found.Where(e => string.Equals(e.Name, exercise, StringComparison.OrdinalIgnoreCase)).ToList();
        var pick = exact.Count == 1 ? exact[0] : found.Count == 1 ? found[0] : null;
        if (pick is null)
            throw new McpException(found.Count == 0
                ? $"No exercise is called '{exercise}'. Try search_exercises."
                : $"'{exercise}' could be: {string.Join(", ", found.Select(e => e.Name).Take(10))}. Ask again with the full name.");
        return await predict.Execute(new GetLiftPredictionInput(pick.Id, DateOnly.FromDateTime(DateTime.UtcNow)), ct);
    }

    [McpServerTool(Name = "predict_races", ReadOnly = true), Description("Predicted race times from the user's running, with how sure each is.")]
    public static Task<GetRacePredictionsOutput> Races(IUseCase<GetRacePredictionsInput, GetRacePredictionsOutput> predict, CancellationToken ct) =>
        predict.Execute(new GetRacePredictionsInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct);

    [McpServerTool(Name = "list_templates", ReadOnly = true), Description("The user's workout templates with their exercises.")]
    public static Task<FindUserWorkoutTemplatesOutput> Templates(
        IUseCase<FindUserWorkoutTemplatesInput, FindUserWorkoutTemplatesOutput> templates,
        [Description("Only templates whose name contains this.")] string? name = null,
        CancellationToken ct = default) =>
        templates.Execute(new FindUserWorkoutTemplatesInput(name), ct);

    [McpServerTool(Name = "list_programs", ReadOnly = true), Description("The user's training programs: days, weeks, start date and changes.")]
    public static Task<ListProgramsOutput> Programs(IUseCase<ListProgramsInput, ListProgramsOutput> programs, CancellationToken ct) =>
        programs.Execute(new ListProgramsInput(), ct);

    [McpServerTool(Name = "get_up_next", ReadOnly = true), Description(
        "The template to do next, as on the dashboard's Today card: the rotation you train, by which muscles are rested " +
        "(rested and recovering muscles with when each is rested, UTC). Null when there are no templates with exercises.")]
    public static Task<GetUpNextOutput> UpNext(IUseCase<GetUpNextInput, GetUpNextOutput> upNext, CancellationToken ct) =>
        upNext.Execute(new GetUpNextInput(), ct);

    [McpServerTool(Name = "plan_week", ReadOnly = true), Description(
        "Can the weekly goal still be reached, and how: sessions still needed, days left, and for each session a day and a template " +
        "whose muscles are rested by then (low readiness moves the first one a day when the week allows). Says plainly when the goal " +
        "can't be reached. Without a weekly goal (or with Goals off) only the next session.")]
    public static Task<PlanWeekOutput> Plan(IUseCase<PlanWeekInput, PlanWeekOutput> plan, CancellationToken ct) =>
        plan.Execute(new PlanWeekInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct);
}
