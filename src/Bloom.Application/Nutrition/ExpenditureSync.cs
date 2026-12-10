using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.LoggedWorkouts;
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
    internal sealed record Inputs(
        IReadOnlyList<IntakeDay> Intake,
        IReadOnlyList<BodyMeasurement> Weighins,
        FormulaInputs Person,
        double FormulaKcal,
        IReadOnlyList<DailyExpenditure> Daily,
        IReadOnlyList<ImportedExpenditure> Imported)
    {
        /// <summary>The latest estimate, or the formula before there is one.</summary>
        public double LatestKcal => Daily.Count > 0
            ? Daily[^1].Kcal
            : Math.Clamp(FormulaKcal, ExpenditureEstimate.MinKcal, ExpenditureEstimate.MaxKcal);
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

        var person = await FormulaInputs(uow, user, weighIns, through, ct);
        var formula = Expenditure.Formula(person);
        var imported = (await uow.Repo<IExpenditureHistoryRepository>().ForUser(user.Id, ct))?.Imported ?? [];
        var daily = Expenditure.Calculate(intake, weighIns.Select(w => (w.Date, (double)w.WeightKg)), formula, through, imported);
        return new Inputs(intake, weighIns, person, formula, daily, imported);
    }

    private static async Task<FormulaInputs> FormulaInputs(
        IUnitOfWork uow, User user, IReadOnlyList<BodyMeasurement> weighIns, DateOnly through, CancellationToken ct)
    {
        var trend = WeightTrend.Trend(weighIns.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), (double)w.WeightKg)));
        var weight = trend.Count > 0 ? trend[^1] : (double)user.Weight;
        var bodyFat = weighIns.LastOrDefault(w => w.BodyFatPct is not null && w.Date > through.AddDays(-BodyFatMaxAgeDays))?.BodyFatPct;

        var end = through.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var sessions = await uow.Repo<ILoggedWorkoutRepository>().CountBetween(user.Id, end.AddDays(-ActivityDays), end, ct);
        var perWeek = sessions > 0 ? sessions / (ActivityDays / 7.0) : user.ActiveDays;

        var age = through.Year - user.BirthDate.Year - (through < user.BirthDate.AddYears(through.Year - user.BirthDate.Year) ? 1 : 0);
        return new FormulaInputs(weight, user.Height, age, user.Sex, (double?)bodyFat, perWeek);
    }
}
