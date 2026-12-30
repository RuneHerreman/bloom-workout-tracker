using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Keeps the stored expenditure estimates (#110) in step with food and weight. Every path that changes a food day or a
/// weigh-in calls <see cref="MarkStale"/> before it commits; <see cref="RecalculateExpenditure"/> picks stale users up.
/// </summary>
public static class ExpenditureSync
{
    /// <summary>Training sessions in this many days before the estimate set the activity factor.</summary>
    public const int ActivityDays = 28;
    /// <summary>A body fat reading older than this isn't used for resting energy (as in the macro calculator).</summary>
    public const int BodyFatMaxAgeDays = 60;

    public static async Task MarkStale(IUnitOfWork uow, UserId userId, CancellationToken ct = default)
    {
        var repo = uow.Repo<IExpenditureHistoryRepository>();
        var history = await repo.ForUser(userId, ct) ?? ExpenditureHistory.Create(userId);
        history.MarkStale();
        await repo.Save(history);
    }

    /// <summary>Everything the estimate is worked out from, up to <paramref name="through"/>.</summary>
    /// <param name="Missing">What the formula can't do without and isn't known: "weight", "height", "birthDate".</param>
    /// <param name="Person">Null while something is missing, and so is <paramref name="FormulaKcal"/>.</param>
    internal sealed record Inputs(
        IReadOnlyList<IntakeDay> Intake,
        IReadOnlyList<BodyMeasurement> Weighins,
        IReadOnlyList<string> Missing,
        FormulaInputs? Person,
        double? FormulaKcal,
        IReadOnlyList<DailyExpenditure> Daily,
        IReadOnlyList<ImportedExpenditure> Imported)
    {
        /// <summary>The latest estimate, or the formula before there is one; null when neither can be worked out.</summary>
        public double? LatestKcal => Daily.Count > 0 ? Daily[^1].Kcal : ClampedFormulaKcal;

        public double? ClampedFormulaKcal => FormulaKcal is { } kcal
            ? Math.Clamp(kcal, ExpenditureEstimate.MinKcal, ExpenditureEstimate.MaxKcal)
            : null;
    }

    internal static async Task<Inputs> Load(IUnitOfWork uow, User user, DateOnly through, CancellationToken ct)
    {
        var from = through.AddDays(-(Expenditure.MaxHistoryDays + Expenditure.WindowDays));
        var foodDays = await uow.Repo<IFoodDayRepository>().ForUser(user.Id, from, through, ct);
        var intake = foodDays
            .Where(d => d.Entries.Count > 0)
            .Select(d => new IntakeDay(d.Date, (double)d.Totals.Kcal, d.Status == FoodDayStatus.Complete))
            .ToList();
        var weighIns = await uow.Repo<IBodyMeasurementRepository>().ForUser(user.Id, from, through, ct);

        var (missing, person) = await FormulaInputs(uow, user, weighIns, through, ct);
        double? formula = person is null ? null : Expenditure.Formula(person);
        var imported = (await uow.Repo<IExpenditureHistoryRepository>().ForUser(user.Id, ct))?.Imported ?? [];
        var daily = Expenditure.Calculate(intake, weighIns.Select(w => (w.Date, (double)w.WeightKg)), formula, through, imported);
        return new Inputs(intake, weighIns, missing, person, formula, daily, imported);
    }

    private static async Task<(IReadOnlyList<string> Missing, FormulaInputs? Person)> FormulaInputs(
        IUnitOfWork uow, User user, IReadOnlyList<BodyMeasurement> weighIns, DateOnly through, CancellationToken ct)
    {
        var trend = WeightTrend.Trend(weighIns.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), (double)w.WeightKg)));
        var weight = trend.Count > 0 ? trend[^1] : (double?)user.Weight;
        var age = user.AgeOn(through);
        if (weight is not { } kg || user.Height is not { } height || age is not { } years)
        {
            List<string> missing = [];
            if (weight is null) missing.Add("weight");
            if (user.Height is null) missing.Add("height");
            if (age is null) missing.Add("birthDate");
            return (missing, null);
        }
        var bodyFat = weighIns.LastOrDefault(w => w.BodyFatPct is not null && w.Date > through.AddDays(-BodyFatMaxAgeDays))?.BodyFatPct;

        var end = through.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var sessions = await uow.Repo<ILoggedWorkoutRepository>().CountBetween(user.Id, WorkoutKinds.Workout, end.AddDays(-ActivityDays), end, ct);
        var perWeek = sessions > 0 ? sessions / (ActivityDays / 7.0) : user.ActiveDays;

        return ([], new FormulaInputs(kg, height, years, user.Sex, (double?)bodyFat, perWeek));
    }
}
