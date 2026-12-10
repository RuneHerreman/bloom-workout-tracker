using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>The nutrient breakdown (nutrients step 3): how much of a total is known, and the average logged day of a range.</summary>
public sealed class NutrientBreakdownTests : ApplicationTestBase
{
    private static readonly DateOnly Monday = new(2026, 11, 30);
    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();

    private LogFoodEntry Log() => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<LogFoodEntry>());
    private GetFoodDay Day() => new(UnitOfWork, StubCurrentUser.With(_alice));
    private GetNutrientSummary Summary() => new(UnitOfWork, StubCurrentUser.With(_alice));

    private static NutrientsData Quick(decimal kcal, decimal? fibre = null, params (string Key, decimal Value)[] other) =>
        new(kcal, 10, 20, 5, fibre, other.ToDictionary(p => p.Key, p => p.Value));

    private Task Add(DateOnly date, NutrientsData n) => Log().Execute(new LogFoodEntryInput(date, Nutrients: n));

    [Fact]
    public void Coverage_ShouldBeTheShareOfCaloriesFromFoodsThatKnowTheNutrient()
    {
        var coverage = NutrientCoverage.Of([
            Nutrients.Create(300, 10, 50, 5, 4, new Dictionary<string, decimal> { ["b1_thiamine"] = 0.5m, ["sodium"] = 200 }),
            Nutrients.Create(100, 5, 10, 2, null, new Dictionary<string, decimal> { ["sodium"] = 100 }),
        ]);

        Assert.Equal(0.75m, coverage["b1_thiamine"]);
        Assert.Equal(1m, coverage["sodium"]);
        Assert.Equal(0.75m, coverage["fibre"]);
        Assert.False(coverage.ContainsKey("iron"));   // nothing knows it: no coverage, not 0 %
        Assert.False(coverage.ContainsKey("energy")); // energy and macros are always known
    }

    [Fact]
    public void Coverage_WithoutCalories_ShouldCountFoods()
    {
        var coverage = NutrientCoverage.Of([
            Nutrients.Create(0, 0, 0, 0, null, new Dictionary<string, decimal> { ["caffeine"] = 80 }),
            Nutrients.Create(0, 0, 0, 0),
        ]);

        Assert.Equal(0.5m, coverage["caffeine"]);
        Assert.Empty(NutrientCoverage.Of([]));
    }

    [Fact]
    public async Task Day_ShouldCarryItsCoverage()
    {
        await Add(Monday, Quick(300, 3, ("iron", 4)));
        await Add(Monday, Quick(200));

        var day = (await Day().Execute(new GetFoodDayInput(Monday))).Day;

        Assert.Equal(4m, day.Totals.Other!["iron"]);
        Assert.Equal(0.6m, day.Coverage!["iron"]);
    }

    [Fact]
    public async Task Summary_ShouldAverageTheLoggedDaysOnly()
    {
        await Add(Monday, Quick(2000, 30, ("sodium", 2400)));
        await Add(Monday.AddDays(2), Quick(1000, 10, ("sodium", 1200)));
        await Add(Monday.AddDays(2), Quick(1000));

        var week = await Summary().Execute(new GetNutrientSummaryInput(Monday, Monday.AddDays(6)));

        Assert.Equal(2, week.LoggedDays);
        Assert.Equal(2000m, week.Average.Kcal);
        Assert.Equal(1800m, week.Average.Other!["sodium"]);
        Assert.Equal(20m, week.Average.FibreG);
        Assert.Equal(0.75m, week.Coverage["sodium"]);
    }

    [Fact]
    public async Task Summary_WithNothingLogged_ShouldBeZero()
    {
        var week = await Summary().Execute(new GetNutrientSummaryInput(Monday, Monday.AddDays(6)));

        Assert.Equal(0, week.LoggedDays);
        Assert.Equal(0m, week.Average.Kcal);
        Assert.Empty(week.Coverage);
    }

    [Fact]
    public async Task Summary_OfThisWeek_ShouldTakeDaysStillToCome()
    {
        var thisMonday = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-((int)DateTime.UtcNow.DayOfWeek + 6) % 7);

        var week = await Summary().Execute(new GetNutrientSummaryInput(thisMonday, thisMonday.AddDays(6)));

        Assert.Equal(thisMonday.AddDays(6), week.To);
    }

    [Theory]
    [InlineData(6, 0, "The range ends before it starts.")]
    [InlineData(0, 92, "A summary covers at most 92 days.")]
    public async Task Summary_ShouldRefuseABadRange(int from, int to, string message)
    {
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Summary().Execute(new GetNutrientSummaryInput(Monday.AddDays(from), Monday.AddDays(to))));

        Assert.Equal(message, e.Message);
    }
}
