using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date: the estimate runs up to it.</param>
/// <param name="Weeks">How many weeks of history, this week included.</param>
public sealed record GetExpenditureInput(DateOnly Today, int Weeks);

/// <param name="Expenditure">Null when Nutrition or Expenditure estimate is switched off.</param>
public sealed record GetExpenditureOutput(ExpenditureData? Expenditure);

/// <summary>
/// Your estimated daily expenditure and the weekly history behind it: intake, expenditure and weight trend. Worked out
/// on the spot from your food and weigh-ins with <see cref="Expenditure"/>, the same maths the stored estimates come
/// from, so it is current even before <see cref="RecalculateExpenditure"/> has run. Never writes.
/// </summary>
public class GetExpenditure(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetExpenditureInput, GetExpenditureOutput>
{
    public const int MaxWeeks = 104;

    public async Task<GetExpenditureOutput> Execute(GetExpenditureInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        if (input.Weeks is < 1 or > MaxWeeks)
            throw new InvalidNutritionException($"Weeks is 1 to {MaxWeeks}.");

        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        if (!user.Preferences.NutritionModule || !user.Preferences.ExpenditureEstimate)
            return new GetExpenditureOutput(null);

        var inputs = await ExpenditureSync.Load(uow, user, input.Today, ct);
        var latest = inputs.Daily.Count > 0 ? inputs.Daily[^1] : null;
        var kcal = latest?.Kcal ?? Math.Clamp(inputs.FormulaKcal, ExpenditureEstimate.MinKcal, ExpenditureEstimate.MaxKcal);

        return new GetExpenditureOutput(new ExpenditureData(
            Round(kcal),
            (latest?.Quality ?? EstimateQuality.Formula).ToString(),
            latest is null ? Expenditure.NeedsLogging : latest.Reason,
            Round(inputs.FormulaKcal),
            Weeks(inputs, input.Today, input.Weeks)));
    }

    private static int Round(double kcal) => (int)Math.Round(kcal / 10, MidpointRounding.AwayFromZero) * 10;

    private static List<ExpenditureWeekData> Weeks(ExpenditureSync.Inputs inputs, DateOnly today, int count)
    {
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var trend = WeightTrend.Trend(inputs.Weighins.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), (double)w.WeightKg)));
        var weighInDates = inputs.Weighins.Select(w => w.Date).ToList(); // oldest first, like the trend
        var daily = inputs.Daily.ToDictionary(d => d.Date);

        var weeks = new List<ExpenditureWeekData>(count);
        for (var i = count - 1; i >= 0; i--)
        {
            var start = monday.AddDays(-7 * i);
            var end = start.AddDays(6);
            var complete = inputs.Intake.Where(d => d.Complete && d.Date >= start && d.Date <= end).ToList();
            var estimates = Enumerable.Range(0, 7).Select(start.AddDays).Where(daily.ContainsKey).Select(d => daily[d].Kcal).ToList();
            var imported = inputs.Imported.Where(d => d.Date >= start && d.Date <= end).ToList();
            var lastWeighIn = weighInDates.FindLastIndex(d => d <= end);

            weeks.Add(new ExpenditureWeekData(
                start,
                complete.Count > 0 ? (int)Math.Round(complete.Average(d => d.Kcal)) : null,
                complete.Count,
                estimates.Count > 0 ? (int)Math.Round(estimates.Average()) : null,
                lastWeighIn >= 0 ? Math.Round((decimal)trend[lastWeighIn], 2) : null,
                imported.Count > 0 ? (int)Math.Round(imported.Average(d => d.Kcal)) : null));
        }
        return weeks;
    }
}
