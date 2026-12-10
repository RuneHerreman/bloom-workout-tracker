using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>The hourly food timeline: entries at a chosen time, moved between hours, picks for an hour, the week strip.</summary>
public sealed class FoodTimelineTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 5);
    private static DateTime At(DateOnly day, int hour, int minute = 0) => day.ToDateTime(new TimeOnly(hour, minute), DateTimeKind.Utc);

    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();

    private CreateFood Create() => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<CreateFood>());
    private LogFoodEntry Log() => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<LogFoodEntry>());
    private UpdateFoodEntry Update() => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<UpdateFoodEntry>());
    private CopyFoodEntries Copy() => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<CopyFoodEntries>());
    private GetRecentFoods Recent() => new(UnitOfWork, StubCurrentUser.With(_alice));
    private GetFoodDays Days() => new(UnitOfWork, StubCurrentUser.With(_alice), new FakeTrainingDaysQuery());
    private SetNutritionTargets Targets() => new(UnitOfWork, StubCurrentUser.With(_alice), new FakeTrainingDaysQuery(), TimeProvider.System, CreateLogger<SetNutritionTargets>());

    private async Task<FoodData> Food(string name) =>
        (await Create().Execute(new CreateFoodInput(name, null, new NutrientsData(100, 5, 10, 3)))).Food;

    private Task<LogFoodEntryOutput> Eat(FoodData food, decimal grams, DateTime at, DateOnly? day = null) =>
        Log().Execute(new LogFoodEntryInput(day ?? Today, FoodId: food.Id, Grams: grams, LoggedAt: at));

    [Fact]
    public async Task Logging_at_an_hour_keeps_that_time()
    {
        var entry = (await Eat(await Food("Skyr"), 200, At(Today, 8, 25))).Entry;
        Assert.Equal(At(Today, 8, 25), entry.LoggedAt);
    }

    [Fact]
    public async Task A_time_on_another_day_is_refused()
    {
        var skyr = await Food("Skyr");
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() => Eat(skyr, 200, At(Today.AddDays(3), 8)));
        Assert.Equal("That time isn't on this day.", e.Message);
    }

    [Fact]
    public async Task Moving_an_entry_to_another_hour_keeps_its_amount()
    {
        var entry = (await Eat(await Food("Penne"), 120, At(Today, 12, 3))).Entry;

        var moved = (await Update().Execute(new UpdateFoodEntryInput(Today, entry.Id, LoggedAt: At(Today, 19)))).Entry;

        Assert.Equal(At(Today, 19), moved.LoggedAt);
        Assert.Equal(120, moved.Grams);
        Assert.Equal(entry.Nutrients, moved.Nutrients);
    }

    [Fact]
    public async Task A_copy_to_another_day_keeps_its_time_of_day()
    {
        var entry = (await Eat(await Food("Granola"), 30, At(Today.AddDays(-1), 7, 45), Today.AddDays(-1))).Entry;

        var copy = (await Copy().Execute(new CopyFoodEntriesInput(Today.AddDays(-1), Today, [entry.Id]))).Entries.Single();

        Assert.Equal(At(Today, 7, 45), copy.LoggedAt);
    }

    [Fact]
    public async Task Picks_for_an_hour_put_what_you_eat_then_first_with_that_amount()
    {
        var skyr = await Food("Skyr");
        var pasta = await Food("Pasta");
        for (var d = 1; d <= 3; d++) await Eat(pasta, 120, At(Today.AddDays(-d), 12, 30), Today.AddDays(-d));
        for (var d = 1; d <= 2; d++) await Eat(skyr, 470, At(Today.AddDays(-d), 8, 10), Today.AddDays(-d));
        await Eat(skyr, 150, At(Today.AddDays(-1), 21), Today.AddDays(-1));

        var morning = (await Recent().Execute(new GetRecentFoodsInput(Today, At(Today, 8)))).Foods;
        var anyTime = (await Recent().Execute(new GetRecentFoodsInput(Today))).Foods;

        Assert.Equal(["Skyr", "Pasta"], morning.Select(r => r.Food.Name));
        Assert.Equal((470, 2), (morning[0].Grams, morning[0].TimesAround));
        Assert.Equal(0, morning[1].TimesAround);
        Assert.Equal("Skyr", anyTime[0].Food.Name); // three times each: the most recent first
        Assert.Equal(150, anyTime[0].Grams);
    }

    [Fact]
    public void Around_a_time_of_day_wraps_past_midnight()
    {
        Assert.True(GetRecentFoods.AroundTimeOfDay(At(Today, 23, 30), At(Today, 0, 30)));
        Assert.False(GetRecentFoods.AroundTimeOfDay(At(Today, 8), At(Today, 12)));
    }

    [Fact]
    public async Task The_week_strip_has_every_day_with_its_totals_and_targets()
    {
        await Targets().Execute(new SetNutritionTargetsInput(2000, 150, 200, 60, Today.AddDays(-2)));
        await Eat(await Food("Rice"), 300, At(Today.AddDays(-1), 19), Today.AddDays(-1));

        var days = (await Days().Execute(new GetFoodDaysInput(Today.AddDays(-3), 4))).Days;

        Assert.Equal([Today.AddDays(-3), Today.AddDays(-2), Today.AddDays(-1), Today], days.Select(d => d.Date));
        Assert.Null(days[0].Targets);
        Assert.Equal(2000, days[1].Targets!.Kcal);
        Assert.Equal((1, 300m), (days[2].Entries, days[2].Totals.Kcal));
        Assert.Equal(0, days[3].Entries);
    }
}
