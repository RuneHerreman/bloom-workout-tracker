using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <summary>More calories on training days, the same over the week (#130): the split to store, and each day's variant.</summary>
internal static class TrainingDayTargets
{
    /// <summary>How far back the training days per week are counted.</summary>
    public const int Weeks = 4;

    /// <summary>The split the goal asks for, over the days trained in the four weeks before <paramref name="from"/>; null = same every day.</summary>
    public static async Task<TrainingSplit?> SplitFor(
        IUnitOfWork uow, ITrainingDaysQuery trainingDays, UserId userId, NutritionGoal? goal, DateOnly from, CancellationToken ct)
    {
        if (goal is not { TrainingShiftPct: > 0 }) return null;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        var days = await trainingDays.Fetch(userId.Value, WorkoutKinds.Workout, from.AddDays(-7 * Weeks), from.AddDays(-1), user.HasValue ? LocalDays.ZoneOf(user.Value) : TimeZoneInfo.Utc, ct);
        decimal perWeek = days.Count / (decimal)Weeks;
        if (perWeek == 0)
        {
            // Nothing logged lately: what the profile plans.
            perWeek = user.HasValue ? user.Value.ActiveDays : 0;
        }
        return perWeek is > 0 and < 7 ? TrainingSplit.Create(goal.TrainingShiftPct, perWeek) : null;
    }

    /// <summary>
    /// The targets each day shows: its training or rest variant, or the average without a split or with the setting off,
    /// with the calories moved by that day's steps (#133).
    /// </summary>
    public static async Task<Func<DateOnly, NutritionTargetsData?>> ForDays(
        IUnitOfWork uow, ITrainingDaysQuery trainingDays, UserId userId, NutritionTargets? targets, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var planned = await Planned(uow, trainingDays, userId, targets, from, to, ct);
        if (targets is null) return planned;
        var steps = await StepTargets.ForDays(uow, userId, from, to, ct);
        var loading = await CarbLoading.ForDays(uow, userId, ct);
        return d => planned(d) is { } t ? loading(d, t with { Kcal = t.Kcal + (steps(d)?.Kcal ?? 0) }) : null;
    }

    private static async Task<Func<DateOnly, NutritionTargetsData?>> Planned(
        IUnitOfWork uow, ITrainingDaysQuery trainingDays, UserId userId, NutritionTargets? targets, DateOnly from, DateOnly to, CancellationToken ct)
    {
        if (targets is null) return _ => null;
        if (!targets.History.Any(t => t.IsSplit && t.From <= to)) return d => targets.On(d)?.ToData();
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (user.HasValue && !user.Value.Preferences.TrainingDayTargets) return d => targets.On(d)?.ToData();

        var trained = await trainingDays.Fetch(userId.Value, WorkoutKinds.Workout, from, to, user.HasValue ? LocalDays.ZoneOf(user.Value) : TimeZoneInfo.Utc, ct);
        return d => targets.On(d) is not { IsSplit: true } average ? targets.On(d)?.ToData()
            : average.ForDay(trained.Contains(d)).ToData() with
            {
                DayKind = trained.Contains(d) ? "Training" : "Rest",
                Average = new AverageTargetsData(average.Kcal, average.ProteinG, average.CarbsG, average.FatG),
            };
    }
}
