using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="From">The first day.</param>
/// <param name="To">The last day, included.</param>
public sealed record GetNutrientSummaryInput(DateOnly From, DateOnly To);

/// <summary>Every nutrient on an average logged day of a range (the breakdown's "week").</summary>
/// <param name="LoggedDays">Days with at least one entry; the average is over these, so an unlogged day doesn't read as fasting.</param>
/// <param name="Average">The totals of the logged days divided by <paramref name="LoggedDays"/>; zero without any.</param>
/// <param name="Coverage">Per nutrient, the share of the range's calories from foods that know it (0–1); missing = none do.</param>
public sealed record NutrientSummaryData(
    DateOnly From, DateOnly To, int LoggedDays, NutrientsData Average, IReadOnlyDictionary<string, decimal> Coverage);

/// <summary>The average logged day of a range, nutrient by nutrient, with how much of it is known.</summary>
public class GetNutrientSummary(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetNutrientSummaryInput, NutrientSummaryData>
{
    public const int MaxDays = 92;

    public async Task<NutrientSummaryData> Execute(GetNutrientSummaryInput input, CancellationToken ct = default)
    {
        // Only the start is checked against today: this week's range runs into days still to come, which are just empty.
        NutritionInput.FoodDate(input.From);
        if (input.To < input.From) throw new InvalidNutritionException("The range ends before it starts.");
        if (input.To.DayNumber - input.From.DayNumber + 1 > MaxDays)
            throw new InvalidNutritionException($"A summary covers at most {MaxDays} days.");

        var days = (await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, input.From, input.To, ct))
            .Where(d => d.Entries.Count > 0)
            .ToList();
        var entries = days.SelectMany(d => d.Entries).Select(e => e.Nutrients).ToList();
        var total = entries.Aggregate(Nutrients.Zero, (sum, n) => sum.Plus(n));
        var average = days.Count == 0 ? Nutrients.Zero : total.Scale(1m / days.Count);
        return new NutrientSummaryData(input.From, input.To, days.Count, average.ToData(), NutrientCoverage.Of(entries));
    }
}
