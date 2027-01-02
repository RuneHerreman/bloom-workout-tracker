using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Date">The client's date.</param>
/// <param name="At">The client's time with its offset, so the hours stay local to the browser (like <c>/recent</c>).</param>
public sealed record GetNextMealInput(DateOnly Date, DateTimeOffset At);

/// <param name="Time">When the meal usually happens today (the client's offset); for what is left after the usual meals, now.</param>
/// <param name="Share">Its usual share of the day's calories; 0 for what is left after the usual meals.</param>
public sealed record MealLeftData(DateTimeOffset Time, double Share, bool Snack, int Kcal, int ProteinG, int CarbsG, int FatG);

/// <param name="Left">What is left of today's targets, never negative.</param>
/// <param name="Meals">The meals left, in time order: the first is the next one. Empty when nothing is left.</param>
/// <param name="IsDefault">The meals come from your waking hours (or the setting), not from your log yet.</param>
public sealed record NextMealData(NutrientsData Left, IReadOnlyList<MealLeftData> Meals, bool IsDefault);

/// <param name="Plan">Null when Nutrition or Food suggestions is off, or no targets are set.</param>
public sealed record GetNextMealOutput(NextMealData? Plan);

/// <summary>How many meals are probably left today and what each can hold, from your own eating times (#179).</summary>
public class GetNextMeal(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays) : IUseCase<GetNextMealInput, GetNextMealOutput>
{
    public async Task<GetNextMealOutput> Execute(GetNextMealInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var prefs = found.Value.Preferences;
        if (!prefs.NutritionModule || !prefs.FoodSuggestions) return new GetNextMealOutput(null);

        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(currentUser.UserId, ct);
        var target = (await TrainingDayTargets.ForDays(uow, trainingDays, currentUser.UserId, targets, input.Date, input.Date, ct))(input.Date);
        if (target is null) return new GetNextMealOutput(null);

        var offset = input.At.Offset;
        int Minute(DateTime utc) => (int)(utc.ToUniversalTime().Add(offset).TimeOfDay.TotalMinutes);
        var days = await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, input.Date.AddDays(-EatingPattern.LearnDays), input.Date, ct);
        IReadOnlyList<Occasion> OccasionsOf(FoodDay d) => EatingPattern.Occasions(d.Entries.Select(e => (Minute(e.LoggedAt), (double)e.Nutrients.Kcal)));

        var complete = days.Where(d => d.Date < input.Date && d.Status == FoodDayStatus.Complete).Select(OccasionsOf).ToList();
        var fixedMeals = prefs.MealsPerDay == 0 ? (int?)null : prefs.MealsPerDay;
        var usual = EatingPattern.Usual(complete, fixedMeals, prefs.FoodTimelineFrom, prefs.FoodTimelineTo);
        var isDefault = fixedMeals is not null || complete.Count < Expenditure.MinCompleteDays;

        var eaten = days.FirstOrDefault(d => d.Date == input.Date);
        var totals = eaten?.Totals ?? Domain.Nutrition.ValueObjects.Nutrients.Zero;
        var left = new NutrientsData(
            Math.Max(0, target.Kcal - totals.Kcal), Math.Max(0, target.ProteinG - totals.ProteinG),
            Math.Max(0, target.CarbsG - totals.CarbsG), Math.Max(0, target.FatG - totals.FatG));
        var meals = EatingPattern.Left(usual, eaten is null ? [] : OccasionsOf(eaten), (int)input.At.TimeOfDay.TotalMinutes,
            (double)left.Kcal, (double)left.ProteinG, (double)left.CarbsG, (double)left.FatG);

        var midnight = new DateTimeOffset(input.Date.ToDateTime(TimeOnly.MinValue), offset);
        return new GetNextMealOutput(new NextMealData(left,
            meals.Select(m => new MealLeftData(midnight.AddMinutes(m.Minute), m.Share, m.Snack,
                (int)Math.Round(m.Kcal), (int)Math.Round(m.ProteinG), (int)Math.Round(m.CarbsG), (int)Math.Round(m.FatG))).ToList(),
            isDefault));
    }
}
