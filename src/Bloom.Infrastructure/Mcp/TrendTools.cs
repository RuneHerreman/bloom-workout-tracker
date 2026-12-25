using System.ComponentModel;
using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Nutrition;
using Bloom.Application.Predictions;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>Reads the pages show that the other tools didn't: critical speed, sleep timing, weight noise, volume per exercise, food over a range.</summary>
[McpServerToolType]
public sealed class TrendTools
{
    private static DateOnly Today(string? today) => McpArguments.OptionalDate(today) ?? DateOnly.FromDateTime(DateTime.UtcNow);

    [McpServerTool(Name = "get_critical_speed", ReadOnly = true), Description(
        "Critical speed and D′ from the last 12 weeks' running best efforts, the efforts used, and how its race times did against Riegel's " +
        "in backtests. Gap says what is missing when it can't be worked out.")]
    public static Task<GetCriticalSpeedOutput> CriticalSpeed(
        IUseCase<GetCriticalSpeedInput, GetCriticalSpeedOutput> speed,
        [Description("yyyy-MM-dd; today when left out.")] string? today = null,
        CancellationToken ct = default) =>
        speed.Execute(new GetCriticalSpeedInput(Today(today)), ct);

    [McpServerTool(Name = "get_sleep_timing", ReadOnly = true), Description(
        "Sleep regularity (the Sleep Regularity Index, 100 perfectly regular and 0 random, with its trend) and social jetlag (minutes between the mid-sleep of " +
        "work days and free days, mid-sleeps in minutes after midnight), as on the sleep page. Null without enough nights.")]
    public static Task<GetSleepTimingOutput> SleepTiming(
        IUseCase<GetSleepTimingInput, GetSleepTimingOutput> timing,
        [Description("yyyy-MM-dd; today when left out.")] string? today = null,
        CancellationToken ct = default) =>
        timing.Execute(new GetSleepTimingInput(Today(today)), ct);

    [McpServerTool(Name = "get_weight_noise", ReadOnly = true), Description(
        "How big a body weight change (kg) has to be to stand out from the user's day-to-day noise, as the weekly review uses it. Null without enough weigh-ins.")]
    public static Task<GetWeightNoiseOutput> WeightNoise(
        IUseCase<GetWeightNoiseInput, GetWeightNoiseOutput> noise,
        [Description("yyyy-MM-dd; today when left out.")] string? today = null,
        CancellationToken ct = default) =>
        noise.Execute(new GetWeightNoiseInput(Today(today)), ct);

    [McpServerTool(Name = "get_exercise_volume", ReadOnly = true), Description(
        "The heaviest weight per month for each exercise logged, as the volume chart shows it, filtered by name, muscle groups or exercise types and months.")]
    public static Task<GetLoggedExerciseVolumeOutput> ExerciseVolume(
        IUseCase<GetLoggedExerciseVolumeInput, GetLoggedExerciseVolumeOutput> volume,
        [Description("Part of the exercise's name.")] string? name = null,
        [Description("Muscle groups, as search_exercises shows them.")] IReadOnlyList<string>? muscleGroups = null,
        [Description("Exercise types, as search_exercises shows them.")] IReadOnlyList<string>? exerciseTypes = null,
        [Description("yyyy-MM: the first month; all history when left out.")] string? fromMonth = null,
        [Description("yyyy-MM: the last month; up to now when left out.")] string? toMonth = null,
        CancellationToken ct = default)
    {
        var (fromYear, fromM) = Month(fromMonth);
        var (toYear, toM) = Month(toMonth);
        return volume.Execute(new GetLoggedExerciseVolumeInput(name, muscleGroups, exerciseTypes, fromYear, fromM, toYear, toM), ct);
    }

    private static (int? Year, int? Month) Month(string? value)
    {
        if (value is null) return (null, null);
        var date = McpArguments.Date(value + "-01");
        return (date.Year, date.Month);
    }

    [McpServerTool(Name = "get_food_days", ReadOnly = true), Description(
        "Each day of a period: whether it is closed, how many entries, its kcal and macro totals and the targets that applied. Every day is listed, logged or not.")]
    public static Task<GetFoodDaysOutput> FoodDays(
        IUseCase<GetFoodDaysInput, GetFoodDaysOutput> days,
        [Description("yyyy-MM-dd; 7 days before 'to' when left out.")] string? from = null,
        [Description("yyyy-MM-dd; today when left out.")] string? to = null,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, 7, GetFoodDays.MaxDays);
        return days.Execute(new GetFoodDaysInput(start, end.DayNumber - start.DayNumber + 1), ct);
    }

    [McpServerTool(Name = "export_food_log", ReadOnly = true), Description(
        "The food log of a period with every entry and its nutrients, day by day, as the data export has it. Use get_food_days for totals only.")]
    public static Task<ExportFoodLogOutput> ExportFood(
        IUseCase<ExportFoodLogInput, ExportFoodLogOutput> export,
        [Description("yyyy-MM-dd; 7 days before 'to' when left out.")] string? from = null,
        [Description("yyyy-MM-dd; today when left out. At most 92 days at a time.")] string? to = null,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, 7, 92);
        return export.Execute(new ExportFoodLogInput(start, end), ct);
    }

    [McpServerTool(Name = "get_recent_foods", ReadOnly = true), Description(
        "The foods logged in the last 30 days, most often logged first, each with the amount logged last time. " +
        "With a time, the foods usually had around then come first.")]
    public static Task<GetRecentFoodsOutput> RecentFoods(
        IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recent,
        [Description("ISO 8601 date and time, to put what is usually eaten then first.")] string? at = null,
        CancellationToken ct = default) =>
        recent.Execute(new GetRecentFoodsInput(DateOnly.FromDateTime(DateTime.UtcNow), McpArguments.Moment(at)?.UtcDateTime), ct);

    [McpServerTool(Name = "list_nutrient_keys", ReadOnly = true), Description(
        "Every nutrient Bloom logs: its key (as set_nutrient_targets takes it), name, unit, group and parent.")]
    public static Task<ListNutrientsOutput> NutrientKeys(IUseCase<ListNutrientsInput, ListNutrientsOutput> list, CancellationToken ct) =>
        list.Execute(new ListNutrientsInput(), ct);
}
