using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <summary>
/// For a race over <see cref="MinMinutes"/> minutes: 8 g of carbs per kg the day before and 2 g per kg at the race
/// breakfast (#353). Only with Nutrition, Cardio and Cardio fuel on; a deleted race takes its targets with it.
/// </summary>
internal static class CarbLoading
{
    public const int MinMinutes = 90;
    private const int KcalPerGramCarbs = 4;

    /// <summary>The targets of each day with the loading folded in; the day itself when it has none.</summary>
    public static async Task<Func<DateOnly, NutritionTargetsData?, NutritionTargetsData?>> ForDays(
        IUnitOfWork uow, UserId userId, CancellationToken ct)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue || user.Value.Preferences is not { NutritionModule: true, CardioModule: true, CardioFuel: true }) return (_, t) => t;
        var fuel = await uow.Repo<ICardioFuelRepository>().ForUser(userId, ct);
        if (!fuel.HasValue) return (_, t) => t;
        var races = fuel.Value.Races.Where(r => r.Minutes > MinMinutes).ToList();
        // Grams per kg need a weight; without one the days keep their own targets.
        if (user.Value.Weight is not { } weight) return (_, t) => t;
        var kg = (double)weight;
        return (date, targets) =>
        {
            if (targets is null) return null;
            if (races.Any(r => r.Date.AddDays(-1) == date))
            {
                var carbs = (int)Math.Round(8 * kg);
                return targets with { CarbsG = carbs, Kcal = targets.Kcal + Math.Max(0, carbs - targets.CarbsG) * KcalPerGramCarbs, DayKind = "CarbLoading" };
            }
            return races.Any(r => r.Date == date) ? targets with { BreakfastCarbsG = (int)Math.Round(2 * kg), DayKind = "RaceDay" } : targets;
        };
    }
}
