using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Body;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;

namespace Bloom.Application.Insights;

/// <summary>What was eaten, as things that might go together with a training day (#134). Only complete food days count.</summary>
internal static class NutritionPredictors
{
    public const string CarbsDayBefore = "CarbsDayBefore";
    public const string KcalDayBefore = "KcalDayBefore";
    public const string ProteinWeek = "ProteinWeek";
    public const string DeficitWeek = "DeficitWeek";

    /// <summary>A week's average needs this many complete days out of its seven.</summary>
    public const int MinWeekDays = 4;
    /// <summary>Eating this much under expenditure on average makes a week one in a deficit.</summary>
    private const double DeficitKcal = 200;

    public static async Task<List<Predictor>> ForDays(
        IUnitOfWork uow, User user, IReadOnlyCollection<DateOnly> days, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var food = (await uow.Repo<IFoodDayRepository>().ForUser(user.Id, from.AddDays(-7), to, ct))
            .Where(d => d.Status == FoodDayStatus.Complete && d.Entries.Count > 0)
            .ToDictionary(d => d.Date, d => d.Totals);
        if (food.Count == 0) return [];

        var dayBefore = days.Where(d => food.ContainsKey(d.AddDays(-1))).ToList();
        var predictors = new List<Predictor>
        {
            new(CarbsDayBefore, PredictorKind.Slope, dayBefore.ToDictionary(d => d, d => (double)food[d.AddDays(-1)].CarbsG), 50),
            new(KcalDayBefore, PredictorKind.Slope, dayBefore.ToDictionary(d => d, d => (double)food[d.AddDays(-1)].Kcal), 250),
        };

        var weighIns = await uow.Repo<IBodyMeasurementRepository>().ForUser(user.Id, from.AddDays(-30), to, ct);
        var protein = new Dictionary<DateOnly, double>();
        foreach (var day in days)
        {
            var week = WeekBefore(day).Where(food.ContainsKey).ToList();
            if (week.Count >= MinWeekDays && weighIns.LastOrDefault(w => w.Date <= day) is { } weight)
                protein[day] = week.Average(d => (double)food[d].ProteinG) / (double)weight.WeightKg;
        }
        predictors.Add(new(ProteinWeek, PredictorKind.Slope, protein, 0.2));

        if (user.Preferences.ExpenditureEstimate)
        {
            var expenditure = (await ExpenditureSync.Load(uow, user, to, ct)).Daily
                // Before there is a real estimate, a "deficit" would only be the formula's guess.
                .Where(e => e.Quality != EstimateQuality.Formula)
                .ToDictionary(e => e.Date, e => e.Kcal);
            var deficit = new Dictionary<DateOnly, double>();
            foreach (var day in days)
            {
                var week = WeekBefore(day).Where(d => food.ContainsKey(d) && expenditure.ContainsKey(d)).ToList();
                if (week.Count >= MinWeekDays)
                    deficit[day] = week.Average(d => expenditure[d] - (double)food[d].Kcal) >= DeficitKcal ? 1 : 0;
            }
            predictors.Add(new(DeficitWeek, PredictorKind.Grouped, deficit));
        }
        return predictors;
    }

    private static IEnumerable<DateOnly> WeekBefore(DateOnly day) => Enumerable.Range(1, 7).Select(i => day.AddDays(-i));
}
