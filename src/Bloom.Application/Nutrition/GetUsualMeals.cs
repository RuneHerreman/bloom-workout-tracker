using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Nutrition;

/// <param name="At">The client's time with its offset, so the hours stay local to the browser (like <c>/next-meal</c>).</param>
public sealed record GetUsualMealsInput(DateTimeOffset At);

public sealed record UsualMealItemData(FoodData Food, decimal Grams);

/// <param name="Minute">The usual time, in minutes since local midnight.</param>
/// <param name="Days">On how many different days you had it.</param>
/// <param name="AroundNow">Its usual time is near the time asked for.</param>
public sealed record UsualMealData(IReadOnlyList<UsualMealItemData> Items, int Minute, int Days, bool AroundNow);

/// <param name="Meals">Those around the time first, then the most frequent.</param>
/// <param name="LoggedDays">Days with food in the window, to say how often "most mornings" is.</param>
public sealed record GetUsualMealsOutput(IReadOnlyList<UsualMealData> Meals, int LoggedDays);

/// <summary>The meals you keep repeating, whether you saved them or not (#180).</summary>
public class GetUsualMeals(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetUsualMealsInput, GetUsualMealsOutput>
{
    public const int Limit = 8;

    public async Task<GetUsualMealsOutput> Execute(GetUsualMealsInput input, CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(input.At.DateTime);
        NutritionInput.FoodDate(today);
        var baskets = await FoodHistory.Baskets(uow, currentUser, today, input.At.Offset, ct);
        if (baskets is null) return new GetUsualMealsOutput([], 0);

        var sets = FoodPairs.UsualSets(baskets);
        var foods = await FoodHistory.Foods(uow, currentUser, sets.SelectMany(s => s.Foods.Select(f => f.Food)), ct);
        var now = (int)input.At.TimeOfDay.TotalMinutes;
        bool Around(int minute) => Math.Min(Math.Abs(minute - now), 1440 - Math.Abs(minute - now)) <= EatingPattern.WindowMinutes;

        var meals = sets
            .Where(s => s.Foods.All(f => foods.ContainsKey(f.Food)))
            .Select(s => new UsualMealData(
                s.Foods.Select(f => new UsualMealItemData(foods[f.Food], f.Grams)).ToList(), s.Minute, s.Days, Around(s.Minute)))
            .OrderByDescending(m => m.AroundNow).ThenByDescending(m => m.Days)
            .Take(Limit)
            .ToList();
        return new GetUsualMealsOutput(meals, baskets.Select(b => b.Day).Distinct().Count());
    }
}
