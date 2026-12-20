using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.Insights;
using Bloom.Application.Users;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>A lift per session, or per week or month when the range is long (best estimate, heaviest set, sets and volume summed).</summary>
public sealed record McpLiftPoint(DateOnly Date, decimal E1rmKg, decimal HeaviestKg, int Sets, decimal VolumeKg, int Sessions, bool IsRecord);

/// <param name="Choices">What else can be asked for in <c>name</c>: lifts, body areas or cardio activities, most trained first (at most 25).</param>
/// <param name="Name">The lift, body area or activity the points belong to; null for training and all cardio together.</param>
/// <param name="Lift">The lift's summary over the range; only for a lift.</param>
public sealed record McpSeries(
    string Kind, DateOnly From, DateOnly To, string Bucket, string? Name, IReadOnlyList<string> Choices, LiftSummary? Lift,
    IReadOnlyList<McpLiftPoint>? LiftPoints, IReadOnlyList<MusclePoint>? MusclePoints, IReadOnlyList<TrainingPoint>? TrainingPoints,
    IReadOnlyList<CardioPoint>? CardioPoints);

/// <summary>An insight without the days behind it.</summary>
public sealed record McpInsight(
    string Outcome, string Predictor, double Effect, double Low, double High, string Unit, bool Better, double? Step, string? StepUnit,
    int Days, int Weeks, bool Steady, bool? Useful);

public sealed record McpInsights(string State, int Days, int NeededDays, IReadOnlyList<McpInsight> Insights);

public sealed record McpInsightRating(string Outcome, string Predictor, string Rating, bool Dismissed);

/// <summary>
/// Series to draw, a workout's note and thumbs on insights (#294). Training science module and Feedback → Insights.
/// The assistant gets dated points (weekly or monthly when the range is long), never every set.
/// </summary>
[McpServerToolType]
public sealed class InsightTools
{
    private const int MaxChoices = 25;

    [McpServerTool(Name = "get_series", ReadOnly = true), Description(
        "A series to chart, as dated points small enough to draw: kind 'lift' (estimated 1RM, heaviest set, volume per session), 'muscle' (sets per body area), " +
        "'training' (workouts, active days, sets, volume, effort and records) or 'cardio' (distance, time and pace). The last year unless a range is given; " +
        "the points are per session or day for up to 90 days, weekly up to about two years and monthly beyond that, unless a bucket is asked for. " +
        "When the name is unclear the candidates come back.")]
    public static async Task<McpSeries> Series(
        IUseCase<GetLiftSeriesInput, GetLiftSeriesOutput> lifts,
        IUseCase<GetMuscleSeriesInput, GetMuscleSeriesOutput> muscles,
        IUseCase<GetTrainingSeriesInput, GetTrainingSeriesOutput> training,
        IUseCase<GetCardioSeriesInput, GetCardioSeriesOutput> cardio,
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog,
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> preferences,
        [Description("lift, muscle, training or cardio.")] string kind,
        [Description("The lift's or cardio activity's name ('Bench Press', 'Running'), or the body area ('Chest'). A lift: the most trained one when left out; cardio: all together.")] string? name = null,
        [Description("First day, yyyy-MM-dd; a year before 'to' when left out.")] string? from = null,
        [Description("Last day, yyyy-MM-dd; today when left out.")] string? to = null,
        [Description("day (a lift: session), week or month; chosen from the length of the range when left out.")] string? bucket = null,
        CancellationToken ct = default)
    {
        var end = McpArguments.OptionalDate(to) ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var start = McpArguments.OptionalDate(from) ?? end.AddDays(-364);
        if (start > end) throw new McpException("'from' must be on or before 'to'.");
        var days = end.DayNumber - start.DayNumber + 1;
        var chosen = (bucket ?? (days <= 90 ? "day" : days <= 800 ? "week" : "month")).ToLowerInvariant() switch
        {
            "day" or "session" => InsightBucket.Day,
            "week" => InsightBucket.Week,
            "month" => InsightBucket.Month,
            _ => throw new McpException("Bucket is day, week or month."),
        };
        var label = chosen.ToString().ToLowerInvariant();

        switch (kind.ToLowerInvariant())
        {
            case "lift":
                {
                    Guid? exercise = name is null ? null : await Exercise(catalog, name, ct);
                    var lift = await lifts.Execute(new GetLiftSeriesInput(exercise, start, end), ct);
                    var selected = lift.Lifts.FirstOrDefault(l => l.ExerciseId == lift.Selected);
                    return new McpSeries("lift", lift.From, lift.To, chosen == InsightBucket.Day ? "session" : label, selected?.Name,
                        [.. lift.Lifts.Select(l => l.Name).Take(MaxChoices)], selected, LiftPoints(lift.Sessions, chosen), null, null, null);
                }
            case "muscle":
                {
                    var area = await muscles.Execute(new GetMuscleSeriesInput(name, start, end, chosen), ct);
                    if (name is not null && !string.Equals(area.Selected, name, StringComparison.OrdinalIgnoreCase))
                        throw new McpException($"'{name}' isn't a body area. Try: {string.Join(", ", area.Muscles.Select(m => m.Muscle))}.");
                    return new McpSeries("muscle", area.From, area.To, label, area.Selected,
                        [.. area.Muscles.Select(m => m.Muscle).Take(MaxChoices)], null, null, area.Points, null, null);
                }
            case "training":
                {
                    var series = await training.Execute(new GetTrainingSeriesInput(start, end, chosen), ct);
                    return new McpSeries("training", series.From, series.To, label, null, [], null, null, null, series.Points, null);
                }
            case "cardio":
                {
                    if (!(await preferences.Execute(new GetUserPreferencesInput(), ct)).Preferences.CardioModule)
                        throw new McpException("Cardio & routes is turned off in Bloom's settings.");
                    Guid? exercise = name is null ? null : await Exercise(catalog, name, ct);
                    var series = await cardio.Execute(new GetCardioSeriesInput(exercise, start, end, chosen), ct);
                    return new McpSeries("cardio", series.From, series.To, label,
                        series.Activities.FirstOrDefault(a => a.ExerciseId == series.Selected)?.Name,
                        [.. series.Activities.Select(a => a.Name).Take(MaxChoices)], null, null, null, null, series.Points);
                }
            default:
                throw new McpException("Kind is lift, muscle, training or cardio.");
        }
    }

    [McpServerTool(Name = "get_workout_insight", ReadOnly = true), Description(
        "What Bloom says about one session: how its main lift went against the trend going into it (percent above or below, the usual spread, the days it is based on) " +
        "and whether the HRV that day was below, within or above normal. Null when there is nothing to say.")]
    public static Task<GetWorkoutInsightOutput> WorkoutInsight(
        IUseCase<GetWorkoutInsightInput, GetWorkoutInsightOutput> insight,
        [Description("The workout's id, from list_workouts.")] Guid id,
        CancellationToken ct) =>
        insight.Execute(new GetWorkoutInsightInput(id), ct);

    [McpServerTool(Name = "list_insights", ReadOnly = true), Description(
        "What goes together with the user's performance and nights (HRV, resting heart rate, sleep): each insight with its outcome and predictor (use them with rate_insight), the effect and its interval, " +
        "how many weeks it held, and whether the user rated it. Without the days behind it.")]
    public static async Task<McpInsights> Insights(
        IUseCase<GetAssociationsInput, GetAssociationsOutput> associations,
        CancellationToken ct)
    {
        var found = (await associations.Execute(new GetAssociationsInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct)).Associations
            ?? throw new McpException("Insights are turned off in Bloom's settings.");
        return new McpInsights(found.State, found.Days, found.NeededDays,
            [.. found.Insights.Select(i => new McpInsight(i.Outcome, i.Predictor, i.Effect, i.Low, i.High, i.Unit, i.Better, i.Step, i.StepUnit, i.Days, i.Weeks, i.Steady, i.Useful))]);
    }

    [McpServerTool(Name = "rate_insight"), Description(
        "Tells Bloom what the user thinks of an insight: 'down' when it is wrong or nonsense (the app's thumbs-down), 'up' when it is useful, 'none' to take " +
        "the rating back. With dismiss the insight is also hidden, as the app's dismiss does; leaving it out shows it again. Outcome and predictor come from list_insights.")]
    public static async Task<McpInsightRating> Rate(
        IUseCase<SaveInsightFeedbackInput, SaveInsightFeedbackOutput> save,
        IUseCase<GetAssociationsInput, GetAssociationsOutput> associations,
        [Description("The insight's outcome: Strength, Volume, RunningPace, NightHrv, NightRestingHr or NightSleep.")] string outcome,
        [Description("The insight's predictor, e.g. SleepLastNight or HrvVsNormal.")] string predictor,
        [Description("down, up or none.")] string rating,
        [Description("Also hide the insight.")] bool dismiss = false,
        CancellationToken ct = default)
    {
        var useful = rating.ToLowerInvariant() switch
        {
            "down" => (bool?)false,
            "up" => true,
            "none" => null,
            _ => throw new McpException("Rating is down, up or none."),
        };
        InsightDismissal? dismissal = null;
        if (dismiss)
        {
            var shown = (await associations.Execute(new GetAssociationsInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct)).Associations?.Insights
                .FirstOrDefault(i => i.Outcome == outcome && i.Predictor == predictor)
                ?? throw new McpException("That insight isn't shown right now, so there is nothing to dismiss. See list_insights.");
            dismissal = new InsightDismissal(shown.Low, shown.High, shown.Step);
        }
        await save.Execute(new SaveInsightFeedbackInput(outcome, predictor, useful, dismissal), ct);
        return new McpInsightRating(outcome, predictor, rating.ToLowerInvariant(), dismiss);
    }

    private static async Task<Guid> Exercise(IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog, string name, CancellationToken ct)
    {
        var found = (await catalog.Execute(new SearchExerciseCatalogInput(name, null, null), ct)).Exercises;
        var exact = found.Where(e => string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase)).ToList();
        var pick = exact.Count == 1 ? exact[0] : found.Count == 1 ? found[0] : null;
        return pick?.Id ?? throw new McpException(found.Count == 0
            ? $"No exercise is called '{name}'. Try search_exercises."
            : $"'{name}' could be: {string.Join(", ", found.Select(e => e.Name).Take(10))}. Ask again with the full name.");
    }

    private static List<McpLiftPoint> LiftPoints(IReadOnlyList<LiftSession> sessions, InsightBucket bucket)
    {
        if (bucket == InsightBucket.Day)
            return [.. sessions.Select(s => new McpLiftPoint(s.Date, s.E1rmKg, s.HeaviestKg, s.Sets, s.VolumeKg, 1, s.IsRecord))];
        return [.. sessions.GroupBy(s => InsightSeries.StartOf(s.Date, bucket)).OrderBy(g => g.Key).Select(g =>
            new McpLiftPoint(g.Key, g.Max(s => s.E1rmKg), g.Max(s => s.HeaviestKg), g.Sum(s => s.Sets), g.Sum(s => s.VolumeKg), g.Count(), g.Any(s => s.IsRecord)))];
    }
}
