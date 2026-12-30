using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Nutrition;

/// <param name="At">The client's time with its offset, so the hours stay local to the browser (like <c>/next-meal</c>).</param>
/// <param name="QuickAdds">Quick adds take part too (<see cref="QuickFoods"/>); only for a client that logs them as quick adds.</param>
public sealed record GetUsualMealsInput(DateTimeOffset At, bool QuickAdds = false);

public sealed record UsualMealItemData(FoodData Food, decimal Grams);

/// <param name="Minute">The usual time, in minutes since local midnight.</param>
/// <param name="Days">On how many different days you had it.</param>
/// <param name="AroundNow">You regularly have it around the time asked for.</param>
public sealed record UsualMealData(IReadOnlyList<UsualMealItemData> Items, int Minute, int Days, bool AroundNow);

/// <param name="Meals">Those around the time first, then the most frequent, recent days counting more.</param>
/// <param name="LoggedDays">Days with food in the window, to say how often "most mornings" is.</param>
public sealed record GetUsualMealsOutput(IReadOnlyList<UsualMealData> Meals, int LoggedDays);

/// <summary>The meals you keep repeating, whether you saved them or not (#180).</summary>
public class GetUsualMeals(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetUsualMealsInput, GetUsualMealsOutput>
{
    public const int Limit = 8;
    /// <summary>Having it around this time on fewer days than this is a coincidence.</summary>
    private const int MinDaysAround = 2;

    public async Task<GetUsualMealsOutput> Execute(GetUsualMealsInput input, CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(input.At.DateTime);
        NutritionInput.FoodDate(today);
        var quick = input.QuickAdds ? new Dictionary<Guid, FoodData>() : null;
        var baskets = await FoodHistory.Baskets(uow, currentUser, today, input.At.Offset, ct, quick);
        if (baskets is null) return new GetUsualMealsOutput([], 0);

        var sets = FoodPairs.UsualSets(baskets);
        var foods = await FoodHistory.Foods(uow, currentUser, sets.SelectMany(s => s.Foods.Select(f => f.Food)), ct, quick);
        var now = (int)input.At.TimeOfDay.TotalMinutes;

        // Today's breakfast is eaten: offering it again an hour later is no help.
        bool JustHad(FoodSet s) => s.Times.Any(t => t.Day == today && EatingPattern.Around(t.Minute, now));

        var meals = sets
            .Where(s => s.Foods.All(f => foods.ContainsKey(f.Food)) && !JustHad(s))
            .Select(s =>
            {
                // From the times themselves: coffee at 8 and at 16 is had at both, not at the average, noon.
                var around = s.Times.Where(t => EatingPattern.Around(t.Minute, now)).ToList();
                var aroundNow = around.Select(t => t.Day).Distinct().Count() >= MinDaysAround;
                var times = aroundNow ? around : s.Times;
                return (Meal: new UsualMealData(s.Foods.Select(f => new UsualMealItemData(foods[f.Food], f.Grams)).ToList(),
                        aroundNow ? FoodPairs.TimeOfDay(around.Select(t => t.Minute)) : s.Minute, s.Days, aroundNow),
                    Score: times.Select(t => t.Day).Distinct().Sum(d => Habit.Weight(d, today)));
            })
            .OrderByDescending(m => m.Meal.AroundNow).ThenByDescending(m => m.Score).ThenByDescending(m => m.Meal.Items.Count)
            .Take(Limit)
            .Select(m => m.Meal)
            .ToList();
        return new GetUsualMealsOutput(meals, baskets.Select(b => b.Day).Distinct().Count());
    }
}
