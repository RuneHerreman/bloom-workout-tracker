using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Nutrition;

public sealed class NutritionDomainTests
{
    private static readonly UserId Owner = EntityId.New<UserId>();
    private static readonly DateOnly Day = new(2026, 12, 5);

    private static Food Bread(UserId? owner = null) => Food.Create(
        owner ?? Owner, "Wholegrain bread", "Bakery", Nutrients.Create(250, 10, 40, 4, 7),
        [ServingSize.Create("slice", 30)]);

    // ── Nutrients ────────────────────────────────────────────────────────────

    [Fact]
    public void Nutrients_Scale_ShouldMultiplyEveryValueAndRound()
    {
        var n = Nutrients.Create(250, 10, 40, 4, 7).Scale(1.5m);
        Assert.Equal(Nutrients.Create(375, 15, 60, 6, 10.5m), n);
    }

    [Fact]
    public void Nutrients_Plus_ShouldKeepFibreUnknownOnlyWhenBothAreUnknown()
    {
        Assert.Null(Nutrients.Create(100, 1, 1, 1).Plus(Nutrients.Create(50, 1, 1, 1)).FibreG);
        Assert.Equal(3m, Nutrients.Create(100, 1, 1, 1, 3).Plus(Nutrients.Create(50, 1, 1, 1)).FibreG);
    }

    [Fact]
    public void Nutrients_Negative_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Nutrients.Create(-1, 0, 0, 0));

    [Theory]
    [InlineData(900, 0, 0, 100, true)]
    [InlineData(901, 0, 0, 0, false)]
    [InlineData(400, 50, 50, 10, false)]
    public void Nutrients_IsPlausiblePer100G(int kcal, int p, int c, int f, bool expected) =>
        Assert.Equal(expected, Nutrients.Create(kcal, p, c, f).IsPlausiblePer100G());

    // ── Food ─────────────────────────────────────────────────────────────────

    [Fact]
    public void Food_For_ShouldScaleThePer100GValues() =>
        Assert.Equal(Nutrients.Create(75, 3, 12, 1.2m, 2.1m), Bread().For(30));

    [Fact]
    public void Food_ImplausiblePer100G_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Food.Create(Owner, "Oil", null, Nutrients.Create(1000, 0, 0, 100)));

    [Fact]
    public void Food_DuplicateServingNames_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Food.Create(Owner, "Bread", null, Nutrients.Create(250, 10, 40, 4),
            [ServingSize.Create("slice", 30), ServingSize.Create("Slice", 40)]));

    // ── FoodDay ──────────────────────────────────────────────────────────────

    [Fact]
    public void LogFood_ShouldSnapshotTheFoodsValues()
    {
        var bread = Bread();
        var day = FoodDay.Create(Owner, Day);

        var entry = day.LogFood(null, Meal.Breakfast, bread, 60, "slice", 2);
        bread.Update("Wholegrain bread", null, Nutrients.Create(400, 20, 60, 8), []);

        Assert.Equal(Nutrients.Create(150, 6, 24, 2.4m, 4.2m), entry.Nutrients);
        Assert.Equal(Nutrients.Create(250, 10, 40, 4, 7), entry.Per100G);
        Assert.Equal("slice", entry.ServingName);
        Assert.Equal(2, entry.ServingCount);
        Assert.Equal(entry.Nutrients, day.Totals);
    }

    [Fact]
    public void LogFood_SameClientIdTwice_ShouldAddOneEntry()
    {
        var day = FoodDay.Create(Owner, Day);
        var clientId = Guid.NewGuid();

        var first = day.LogFood(clientId, Meal.Lunch, Bread(), 60);
        var second = day.LogFood(clientId, Meal.Lunch, Bread(), 90);

        Assert.Same(first, second);
        Assert.Single(day.Entries);
        Assert.Equal(60, day.Entries[0].Grams);
    }

    [Fact]
    public void LogFood_SomeoneElsesFood_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() =>
            FoodDay.Create(Owner, Day).LogFood(null, Meal.Lunch, Bread(EntityId.New<UserId>()), 60));

    [Fact]
    public void QuickAdd_ShouldCountInTheTotals()
    {
        var day = FoodDay.Create(Owner, Day);
        day.LogFood(null, Meal.Lunch, Bread(), 100);

        var quick = day.QuickAdd(null, Meal.Dinner, "Restaurant", Nutrients.Create(900, 40, 80, 40));

        Assert.True(quick.IsQuickAdd);
        Assert.Equal(1150, day.Totals.Kcal);
        Assert.Equal(50, day.Totals.ProteinG);
    }

    [Fact]
    public void QuickAdd_WithoutName_ShouldBeCalledQuickAdd() =>
        Assert.Equal("Quick add", FoodDay.Create(Owner, Day).QuickAdd(null, Meal.Snacks, " ", Nutrients.Create(100, 0, 0, 0)).Name);

    [Fact]
    public void UpdateAmount_ShouldUseTheSnapshotAndMoveMeal()
    {
        var day = FoodDay.Create(Owner, Day);
        var entry = day.LogFood(null, Meal.Breakfast, Bread(), 60);

        day.UpdateAmount(entry.Id, Meal.Lunch, 120);

        Assert.Equal(Meal.Lunch, entry.Meal);
        Assert.Equal(300, entry.Nutrients.Kcal);
    }

    [Fact]
    public void UpdateAmount_OnAQuickAdd_ShouldThrow()
    {
        var day = FoodDay.Create(Owner, Day);
        var quick = day.QuickAdd(null, Meal.Snacks, "Bar", Nutrients.Create(200, 10, 20, 8));
        Assert.Throws<InvalidOperationException>(() => day.UpdateAmount(quick.Id, Meal.Snacks, 50));
    }

    [Fact]
    public void Remove_ShouldTakeTheEntryOutOfTheTotals()
    {
        var day = FoodDay.Create(Owner, Day);
        var entry = day.LogFood(null, Meal.Breakfast, Bread(), 60);

        day.Remove(entry.Id);

        Assert.Empty(day.Entries);
        Assert.Equal(0, day.Totals.Kcal);
    }

    [Fact]
    public void NewDay_ShouldBeComplete_AndCanBeMarkedIncomplete()
    {
        var day = FoodDay.Create(Owner, Day);
        Assert.Equal(FoodDayStatus.Complete, day.Status);

        day.SetStatus(FoodDayStatus.Incomplete);

        Assert.Equal(FoodDayStatus.Incomplete, day.Status);
    }

    [Fact]
    public void Targets_OutOfRange_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => NutritionTargets.Create(Owner, 300, 100, 100, 50));
}
