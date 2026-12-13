using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="From">The first day.</param>
/// <param name="To">The last day (the client's today).</param>
public sealed record ExportFoodLogInput(DateOnly From, DateOnly To);

/// <param name="Targets">The targets that applied that day; null when none did.</param>
/// <param name="ExpenditureKcal">The estimate for that day; null without one, or with the estimate off.</param>
public sealed record FoodExportDayData(
    DateOnly Date, string Status, IReadOnlyList<FoodEntryData> Entries, NutrientsData Totals,
    NutritionTargetsData? Targets, int? ExpenditureKcal);

/// <param name="Expenditure">Whether the expenditure estimate is on: off leaves its column out.</param>
/// <param name="Days">Every day with food, targets or an estimate, oldest first; none when no food was logged in the range.</param>
public sealed record ExportFoodLogOutput(bool Expenditure, IReadOnlyList<FoodExportDayData> Days);

/// <summary>The food log over a date range in one call, for the data export (#126).</summary>
public class ExportFoodLog(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays)
    : IUseCase<ExportFoodLogInput, ExportFoodLogOutput>
{
    public async Task<ExportFoodLogOutput> Execute(ExportFoodLogInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.From);
        NutritionInput.Date(input.To);
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        if (!user.Preferences.NutritionModule)
            throw new NutritionModuleOffException("Nutrition is switched off in your settings. Turn it on to export it.");
        var withExpenditure = user.Preferences.ExpenditureEstimate;

        var logged = (await uow.Repo<IFoodDayRepository>().ForUser(user.Id, input.From, input.To, ct))
            .Where(d => d.Entries.Count > 0)
            .ToDictionary(d => d.Date);
        if (logged.Count == 0)
            return new ExportFoodLogOutput(withExpenditure, []);

        var estimates = withExpenditure
            ? (await ExpenditureSync.Load(uow, user, input.To, ct)).Daily.ToDictionary(d => d.Date, d => (int)Math.Round(d.Kcal))
            : [];
        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(user.Id, ct);

        // Starts at the first day something is known about: targets apply forever after, so they alone can't set the start.
        var first = logged.Keys.Concat(estimates.Keys)
            .Concat((targets?.History ?? []).Select(t => t.From).Where(d => d > DateOnly.MinValue))
            .Where(d => d >= input.From)
            .Min();
        var targetsOn = await TrainingDayTargets.ForDays(uow, trainingDays, user.Id, targets, first, input.To, ct);

        var days = new List<FoodExportDayData>();
        for (var date = first; date <= input.To; date = date.AddDays(1))
        {
            var day = logged.GetValueOrDefault(date);
            var target = targetsOn(date);
            int? expenditure = estimates.TryGetValue(date, out var kcal) ? kcal : null;
            if (day is null && target is null && expenditure is null) continue;
            var data = day?.ToData() ?? NutritionMapping.EmptyDay(date);
            days.Add(new FoodExportDayData(date, data.Status, data.Entries, data.Totals, target, expenditure));
        }
        return new ExportFoodLogOutput(withExpenditure, days);
    }
}
