using System.ComponentModel;
using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.Health;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Reviews;
using Bloom.Application.Users;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

public sealed record McpBodyMetrics(DateOnly From, DateOnly To, decimal? ChangeKg, IReadOnlyList<BodyMeasurementData> Entries);

public sealed record McpHealthDay(
    DateOnly Date, int? Steps, decimal? ActiveKcal, int? ActiveMinutes,
    int? AsleepMinutes, int? DeepMinutes, int? RemMinutes, int? SleepScore, TimeOnly? Bedtime, TimeOnly? WakeTime,
    int? RestingHr, decimal? HrvMs, decimal? SpO2Pct, decimal? Vo2Max);

public sealed record McpHealthMetrics(DateOnly From, DateOnly To, IReadOnlyList<McpHealthDay> Days);

/// <summary>One day of the week for the heatmap: how many sessions and sets, and which muscle groups they trained.</summary>
public sealed record McpWeekDay(DateOnly Date, int Sessions, int Sets, IReadOnlyList<string> Muscles);

public sealed record McpWeekSummary(
    DateOnly From, DateOnly To, PeriodMetrics Week, PeriodMetrics WeekBefore, IReadOnlyList<PeriodPr> Prs, GoalProgress? Goal,
    IReadOnlyList<McpWeekDay> Days);

/// <summary>Read-only MCP tools for body, health and the week as a whole (#70).</summary>
[McpServerToolType]
public sealed class HealthTools
{
    [McpServerTool(Name = "get_body_metrics", ReadOnly = true), Description(
        "Body weight (kg) and body fat from the body log, oldest first. The last 90 days unless a range is given.")]
    public static async Task<McpBodyMetrics> Body(
        IUseCase<ListBodyMeasurementsInput, ListBodyMeasurementsOutput> list,
        [Description("First day, yyyy-MM-dd.")] string? from = null,
        [Description("Last day, yyyy-MM-dd; today when left out.")] string? to = null,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, defaultDays: 90, maxDays: 731);
        var entries = (await list.Execute(new ListBodyMeasurementsInput(start, end), ct)).Entries;
        return new McpBodyMetrics(start, end, entries.Count < 2 ? null : entries[^1].WeightKg - entries[0].WeightKg, entries);
    }

    [McpServerTool(Name = "get_health_metrics", ReadOnly = true), Description(
        "Sleep, steps, resting heart rate and HRV per day, from the user's devices. The last 14 days unless a range is given.")]
    public static async Task<McpHealthMetrics> Health(
        IUseCase<GetHealthDataInput, GetHealthDataOutput> health,
        [Description("First day, yyyy-MM-dd. A night belongs to the day of waking up.")] string? from = null,
        [Description("Last day, yyyy-MM-dd; today when left out.")] string? to = null,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, defaultDays: 14, maxDays: 92);
        var data = await health.Execute(new GetHealthDataInput(start, end), ct);

        var activity = data.Activity.ToDictionary(a => a.Date);
        var heart = data.Heart.ToDictionary(h => h.Date);
        var sleep = data.Sleep.GroupBy(s => s.Date).ToDictionary(g => g.Key, g => g.ToList());

        var days = activity.Keys.Union(heart.Keys).Union(sleep.Keys).Order().Select(date =>
        {
            var a = activity.GetValueOrDefault(date);
            var h = heart.GetValueOrDefault(date);
            var naps = sleep.GetValueOrDefault(date);
            // Naps add to the total; the times are the main sleep's.
            var night = naps?.MaxBy(s => s.AsleepMin);
            return new McpHealthDay(
                date, a?.Steps, a?.ActiveKcal, a?.ActiveMinutes,
                naps?.Sum(s => s.AsleepMin), night?.DeepMin, night?.RemMin, night?.Score, night?.Bedtime, night?.WakeTime,
                h?.RestingHr, h?.HrvRmssdMs, h?.SpO2Pct, h?.Vo2Max);
        }).ToList();

        return new McpHealthMetrics(start, end, days);
    }

    [McpServerTool(Name = "get_readiness", ReadOnly = true), McpMeta("ui", JsonValue = McpApps.ReadinessUi), McpMeta("ui/resourceUri", McpApps.Readiness), Description(
        "How recovered the user is: HRV, resting heart rate and sleep against their own baseline, with the reasons in words.")]
    public static async Task<GetReadinessOutput> Readiness(
        IUseCase<GetReadinessInput, GetReadinessOutput> readiness,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        CancellationToken ct = default) =>
        await readiness.Execute(new GetReadinessInput(McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(DateTime.UtcNow)), ct);

    [McpServerTool(Name = "get_weekly_summary", ReadOnly = true), McpMeta("ui", JsonValue = McpApps.WeekUi), McpMeta("ui/resourceUri", McpApps.Week), Description(
        "One week (Monday to Sunday) next to the week before: sessions, sets per muscle group, volume, cardio, sleep, records and the weekly goal.")]
    public static async Task<McpWeekSummary> Week(
        IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput> summary,
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> preferences,
        IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput> workouts,
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog,
        [Description("Any day in the week, yyyy-MM-dd; this week when left out.")] string? week = null,
        CancellationToken ct = default)
    {
        var day = McpArguments.OptionalDate(week) ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var monday = day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
        var output = await summary.Execute(new GetPeriodSummaryInput(monday, monday.AddDays(6)), ct);
        var p = (await preferences.Execute(new GetUserPreferencesInput(), ct)).Preferences;

        // The same as the review page shows: nothing from a module that's off, and no weight when it's to be hidden.
        PeriodMetrics Shown(PeriodMetrics m)
        {
            var h = m.Health;
            if (!p.HealthDataModule) h = h with { AvgSleepMinutes = null, AvgRestingHr = null, AvgSteps = null };
            if (p.HideSensitiveNumbers) h = h with { WeightKg = null, WeightChangeKg = null };
            return m with { Health = h, Cardio = p.CardioModule ? m.Cardio : new CardioSummary(0, 0, 0) };
        }

        // Per day, for the heatmap: sessions, sets and the muscle groups of the exercises trained.
        var muscles = (await catalog.Execute(new SearchExerciseCatalogInput(null, null, null), ct)).Exercises
            .GroupBy(e => e.Name, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First().TargetMuscles.Select(m => m.Value).ToList(), StringComparer.OrdinalIgnoreCase);
        var done = (await workouts.Execute(new ListWorkoutSummariesInput(output.From, output.To, null, 100), ct)).Workouts;
        var days = Enumerable.Range(0, 7).Select(i => output.From.AddDays(i)).Select(date =>
        {
            var that = done.Where(w => DateOnly.FromDateTime(w.LoggedAt) == date).ToList();
            return new McpWeekDay(
                date, that.Count, that.Sum(w => w.Sets),
                that.SelectMany(w => w.Exercises).SelectMany(e => muscles.GetValueOrDefault(e) ?? []).Distinct().Order().ToList());
        }).ToList();

        return new McpWeekSummary(output.From, output.To, Shown(output.Current), Shown(output.Previous), output.Prs, output.Goal, days);
    }
}
