using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Meals left today and what each can hold (#179): the maths, then the use case with a log behind it.</summary>
public sealed class EatingPatternTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private static int M(int hour, int minute = 0) => hour * 60 + minute;
    private static DateTime Utc(DateOnly day, int hour, int minute = 0) => day.ToDateTime(new TimeOnly(hour, minute), DateTimeKind.Utc);

    private static IReadOnlyList<Occasion> Day(params (int Hour, int Minute, double Kcal)[] o) =>
        o.Select(x => new Occasion(M(x.Hour, x.Minute), x.Kcal)).ToList();

    /// <summary>Breakfast ~08:00 (25 %), lunch ~12:30 (30 %), dinner ~19:00 (45 %) on <paramref name="count"/> days, a little jitter.</summary>
    private static List<IReadOnlyList<Occasion>> ThreeMeals(int count) =>
        Enumerable.Range(0, count).Select(i => Day((8, i % 3 * 10, 500), (12, 20 + i % 3 * 10, 600), (19, i % 3 * 10, 900))).ToList();

    [Fact]
    public void Entries_under_45_minutes_apart_are_one_occasion()
    {
        var occasions = EatingPattern.Occasions([(M(12, 10), 100), (M(12, 40), 200), (M(13, 30), 50)]);

        Assert.Equal([new Occasion(M(12, 10), 300), new Occasion(M(13, 30), 50)], occasions);
    }

    [Fact]
    public void Usual_meals_follow_your_log_with_their_median_share()
    {
        var usual = EatingPattern.Usual(ThreeMeals(14), null, 6, 23);

        Assert.Equal(3, usual.Count);
        Assert.Equal([M(8, 10), M(12, 30), M(19, 10)], usual.Select(m => m.Minute), (a, b) => Math.Abs(a - b) <= 2);
        Assert.Equal([0.25, 0.30, 0.45], usual.Select(m => Math.Round(m.Share, 2)));
    }

    [Fact]
    public void Under_seven_complete_days_the_default_inside_the_waking_hours_is_used()
    {
        var usual = EatingPattern.Usual(ThreeMeals(6), null, 6, 23);

        Assert.Equal([M(7), M(14, 30), M(19)], usual.Select(m => m.Minute));
        Assert.Equal([0.30, 0.35, 0.35], usual.Select(m => m.Share));
    }

    [Fact]
    public void A_fixed_number_of_meals_wins_over_the_log()
    {
        Assert.Equal(4, EatingPattern.Usual(ThreeMeals(14), 4, 6, 23).Count);
        Assert.Equal(3, EatingPattern.Usual(ThreeMeals(14), 3, 6, 23).Count);
    }

    [Fact]
    public void Times_either_side_of_midnight_are_close()
    {
        var days = Enumerable.Range(0, 10).Select(i => Day((8, 0, 500), (19, 0, 900), i % 2 == 0 ? (23, 30, 100) : (0, 30, 100))).ToList();

        var usual = EatingPattern.Usual(days, null, 6, 23);

        Assert.Equal(3, usual.Count);
        var late = usual.Single(m => m.Minute is > 1380 or < 120);
        Assert.Equal(0, late.Minute); // midway between 23:30 and 00:30, not a meal at lunchtime
    }

    private static readonly IReadOnlyList<UsualMeal> Usual = [new(M(8), 0.25), new(M(12, 30), 0.30), new(M(19), 0.45)];

    [Fact]
    public void At_14_00_only_dinner_is_left_with_everything()
    {
        var left = EatingPattern.Left(Usual, Day((8, 0, 500), (12, 30, 600)), M(14), 1200, 80, 120, 40);

        var dinner = Assert.Single(left);
        Assert.Equal((M(19), 1200, 80, 120, 40), (dinner.Minute, dinner.Kcal, dinner.ProteinG, dinner.CarbsG, dinner.FatG));
    }

    [Fact]
    public void At_10_00_with_breakfast_logged_lunch_and_dinner_share_what_is_left()
    {
        var left = EatingPattern.Left(Usual, Day((8, 0, 500)), M(10), 1600, 100, 100, 100);

        Assert.Equal([M(12, 30), M(19)], left.Select(m => m.Minute));
        Assert.Equal([640, 960], left.Select(m => m.Kcal));
    }

    [Fact]
    public void Dinner_is_still_left_an_hour_late_but_not_two()
    {
        Assert.Single(EatingPattern.Left(Usual, Day((8, 0, 500), (12, 30, 600)), M(20), 800, 0, 0, 0));
        Assert.Empty(EatingPattern.Left(Usual, Day((8, 0, 500), (12, 30, 600)), M(21), 0, 0, 0, 0));
        Assert.True(EatingPattern.Left(Usual, Day((8, 0, 500), (12, 30, 600)), M(21), 300, 0, 0, 0).Single().Snack);
    }

    [Fact]
    public void All_meals_done_with_300_left_is_one_snack_and_over_target_is_nothing()
    {
        var done = Day((8, 0, 500), (12, 30, 600), (19, 0, 900));

        var snack = Assert.Single(EatingPattern.Left(Usual, done, M(20), 300, 20, 30, 10));
        Assert.True(snack.Snack);
        Assert.Equal(300, snack.Kcal);
        Assert.Empty(EatingPattern.Left(Usual, done, M(20), -250, -5, -5, -5));
    }

    [Theory]
    [InlineData(400, true)]
    [InlineData(401, false)]
    [InlineData(2450, false)]
    public void Only_a_small_amount_left_after_the_usual_meals_is_a_snack(double kcal, bool snack)
    {
        var done = Day((8, 0, 500), (12, 30, 600), (19, 0, 900));

        var left = Assert.Single(EatingPattern.Left(Usual, done, M(20), kcal, 119, 30, 10));

        Assert.Equal((snack, 0, M(20), kcal), (left.Snack, left.Share, left.Minute, left.Kcal));
    }

    // ── use case ──

    private async Task<(User, GetNextMeal)> Seed(int completeDays = 14, Action<User>? setup = null)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        setup?.Invoke(user);
        await UserRepository.Save(user);
        await new SetNutritionTargets(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery(), TimeProvider.System,
            CreateLogger<SetNutritionTargets>()).Execute(new SetNutritionTargetsInput(2000, 150, 200, 60, Today.AddDays(-60)));
        for (var i = 1; i <= completeDays; i++)
        {
            var day = FoodDay.Create(user.Id, Today.AddDays(-i));
            day.QuickAdd(null, "Breakfast", Nutrients.Create(500, 30, 50, 15), Utc(day.Date, 8));
            day.QuickAdd(null, "Lunch", Nutrients.Create(600, 40, 60, 20), Utc(day.Date, 12, 30));
            day.QuickAdd(null, "Dinner", Nutrients.Create(900, 60, 80, 30), Utc(day.Date, 19));
            day.SetStatus(FoodDayStatus.Complete);
            await FoodDayRepository.Save(day);
        }
        return (user, new GetNextMeal(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery()));
    }

    private static GetNextMealInput Ask(int hour, int offsetHours = 0) =>
        new(Today, new DateTimeOffset(Today.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.FromHours(offsetHours)));

    [Fact]
    public async Task The_answer_uses_your_log_and_what_is_left_of_the_target()
    {
        var (user, get) = await Seed();
        var day = FoodDay.Create(user.Id, Today);
        day.QuickAdd(null, "Breakfast", Nutrients.Create(500, 30, 50, 15), Utc(Today, 8));
        await FoodDayRepository.Save(day);

        var plan = (await get.Execute(Ask(10))).Plan!;

        Assert.False(plan.IsDefault);
        Assert.Equal(1500, plan.Left.Kcal);
        Assert.Equal([600, 900], plan.Meals.Select(m => m.Kcal)); // 1500 × 30/75 and 45/75
        Assert.Equal(12, plan.Meals[0].Time.Hour);
    }

    [Fact]
    public async Task Hours_are_the_clients_not_the_servers()
    {
        var (user, get) = await Seed(setup: _ => { });
        // Same log, but the client is two hours east: dinner (19:00 UTC) is 21:00 there, lunch 14:30.
        foreach (var d in await FoodDayRepository.ForUser(user.Id, Today.AddDays(-30), Today, default))
            foreach (var e in d.Entries) Assert.True(e.LoggedAt.Hour is 8 or 12 or 19);

        var plan = (await get.Execute(Ask(17, 2))).Plan!;

        Assert.Equal(21, Assert.Single(plan.Meals).Time.Hour);
    }

    [Fact]
    public async Task Under_a_week_of_complete_days_says_it_is_a_default()
    {
        var (_, get) = await Seed(completeDays: 3);

        var plan = (await get.Execute(Ask(6))).Plan!;

        Assert.True(plan.IsDefault);
        Assert.Equal(3, plan.Meals.Count);
    }

    [Fact]
    public async Task Meals_per_day_fixes_the_number_of_meals()
    {
        var (_, get) = await Seed(setup: u => u.UpdatePreferences(new PreferenceChanges { MealsPerDay = 4 }));

        Assert.Equal(4, (await get.Execute(Ask(6))).Plan!.Meals.Count);
    }

    [Fact]
    public async Task Without_food_suggestions_or_nutrition_there_is_no_plan()
    {
        var (_, off) = await Seed(setup: u => u.UpdatePreferences(new PreferenceChanges { FoodSuggestions = false }));
        var (_, module) = await Seed(setup: u => u.UpdatePreferences(new PreferenceChanges { NutritionModule = false }));

        Assert.Null((await off.Execute(Ask(10))).Plan);
        Assert.Null((await module.Execute(Ask(10))).Plan);
    }
}
