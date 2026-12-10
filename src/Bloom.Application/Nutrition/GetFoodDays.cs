using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <param name="From">The first day.</param>
/// <param name="Days">How many days from it (the food page's week strip asks for 7).</param>
public sealed record GetFoodDaysInput(DateOnly From, int Days = 7);

/// <summary>One day in a strip: its totals and the targets that applied that day (null when none did).</summary>
public sealed record FoodDaySummaryData(DateOnly Date, string Status, int Entries, NutrientsData Totals, NutritionTargetsData? Targets);

public sealed record GetFoodDaysOutput(IReadOnlyList<FoodDaySummaryData> Days);

/// <summary>Totals against targets for a run of days, in one call: every day is in the list, logged or not.</summary>
public class GetFoodDays(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays) : IUseCase<GetFoodDaysInput, GetFoodDaysOutput>
{
    /// <summary>A year and a bit: the Insights nutrition graphs read a whole range in one call.</summary>
    public const int MaxDays = 400;

    public async Task<GetFoodDaysOutput> Execute(GetFoodDaysInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.From);
        var count = Math.Clamp(input.Days, 1, MaxDays);
        var to = input.From.AddDays(count - 1);
        var logged = (await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, input.From, to, ct)).ToDictionary(d => d.Date);
        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(currentUser.UserId, ct);
        var targetsOn = await TrainingDayTargets.ForDays(uow, trainingDays, currentUser.UserId, targets, input.From, to, ct);

        var days = Enumerable.Range(0, count).Select(i =>
        {
            var date = input.From.AddDays(i);
            var data = logged.TryGetValue(date, out var day) ? day.ToData() : NutritionMapping.EmptyDay(date);
            return new FoodDaySummaryData(date, data.Status, data.Entries.Count, data.Totals, targetsOn(date));
        }).ToList();
        return new GetFoodDaysOutput(days);
    }
}
