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

    // ── Other nutrients ──────────────────────────────────────────────────────

    private static Nutrients With(params (string Key, decimal Value)[] other) =>
        Nutrients.Create(100, 5, 10, 2, null, other.ToDictionary(p => p.Key, p => p.Value));

    [Fact]
    public void Nutrients_Scale_ShouldScaleTheOtherNutrientsToo()
    {
        var half = With(("sodium", 400), ("b1_thiamine", 0.07m)).Scale(0.5m);

        Assert.Equal(200m, half["sodium"]);
        Assert.Equal(0.04m, half["b1_thiamine"]); // two decimals, away from zero
    }

    [Fact]
    public void Nutrients_Plus_ShouldKeepWhatEitherSideKnows_AndLeaveTheRestUnknown()
    {
        var sum = With(("sodium", 400), ("iron", 2)).Plus(With(("sodium", 100), ("vitamin_c", 30)));

        Assert.Equal(500m, sum["sodium"]);
        Assert.Equal(2m, sum["iron"]);
        Assert.Equal(30m, sum["vitamin_c"]);
        Assert.Null(sum["calcium"]);
        Assert.Null(sum[NutrientCatalog.Fibre]);
        Assert.Equal(200m, sum[NutrientCatalog.Energy]);
    }

    [Fact]
    public void Nutrients_ShouldBeEqualByValue_IncludingTheOtherNutrients()
    {
        Assert.Equal(With(("sodium", 400), ("iron", 2)), With(("iron", 2), ("sodium", 400)));
        Assert.NotEqual(With(("sodium", 400)), With(("sodium", 401)));
        Assert.NotEqual(With(("sodium", 400)), With());
    }

    [Theory]
    [InlineData("vitamin_x")]  // not in the catalog
    [InlineData("fibre")]      // a field of its own
    [InlineData("energy")]
    public void Nutrients_ShouldRefuseKeysOutsideTheOtherNutrients(string key) =>
        Assert.Throws<ArgumentException>(() => With((key, 1)));

    [Fact]
    public void Nutrients_ShouldRefuseNegativeOtherNutrients() =>
        Assert.ThrowsAny<Exception>(() => With(("sodium", -1)));

    [Fact]
    public void Recipe_ShouldCarryTheIngredientsOtherNutrients()
    {
        var oats = Food.Create(Owner, "Oats", null, With(("iron", 4)));
        var milk = Food.Create(Owner, "Milk", null, With(("calcium", 120)));

        var per100 = Food.RecipePer100G([RecipeIngredient.Create(oats, 100), RecipeIngredient.Create(milk, 300)], 400);

        Assert.Equal(1m, per100["iron"]);
        Assert.Equal(90m, per100["calcium"]);
    }

    // ── Food icon ────────────────────────────────────────────────────────────

    [Fact]
    public void Food_SetIcon_ShouldKeepTheEmojiAndClearOnBlank()
    {
        var food = Bread();
        food.SetIcon(" 🍞 ");
        Assert.Equal("🍞", food.Icon);
        food.SetIcon("  ");
        Assert.Null(food.Icon);
    }

    [Fact]
    public void Food_SetIcon_ShouldRejectMoreThanOneShortSequence()
    {
        Assert.Throws<ArgumentException>(() => Bread().SetIcon(string.Concat(Enumerable.Repeat("🍞", 9))));
    }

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

        var entry = day.LogFood(null, bread, 60, "slice", 2);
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

        var first = day.LogFood(clientId, Bread(), 60);
        var second = day.LogFood(clientId, Bread(), 90);

        Assert.Same(first, second);
        Assert.Single(day.Entries);
        Assert.Equal(60, day.Entries[0].Grams);
    }

    [Fact]
    public void LogFood_SomeoneElsesFood_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() =>
            FoodDay.Create(Owner, Day).LogFood(null, Bread(EntityId.New<UserId>()), 60));

    [Fact]
    public void QuickAdd_ShouldCountInTheTotals()
    {
        var day = FoodDay.Create(Owner, Day);
        day.LogFood(null, Bread(), 100);

        var quick = day.QuickAdd(null, "Restaurant", Nutrients.Create(900, 40, 80, 40));

        Assert.True(quick.IsQuickAdd);
        Assert.Equal(1150, day.Totals.Kcal);
        Assert.Equal(50, day.Totals.ProteinG);
    }

    [Fact]
    public void QuickAdd_WithoutName_ShouldBeCalledQuickAdd() =>
        Assert.Equal("Quick add", FoodDay.Create(Owner, Day).QuickAdd(null, " ", Nutrients.Create(100, 0, 0, 0)).Name);

    [Fact]
    public void UpdateAmount_ShouldUseTheSnapshot()
    {
        var day = FoodDay.Create(Owner, Day);
        var entry = day.LogFood(null, Bread(), 60);

        day.UpdateAmount(entry.Id, 120);
        Assert.Equal(300, entry.Nutrients.Kcal);
    }

    [Fact]
    public void UpdateAmount_OnAQuickAdd_ShouldThrow()
    {
        var day = FoodDay.Create(Owner, Day);
        var quick = day.QuickAdd(null, "Bar", Nutrients.Create(200, 10, 20, 8));
        Assert.Throws<InvalidOperationException>(() => day.UpdateAmount(quick.Id, 50));
    }

    [Fact]
    public void Remove_ShouldTakeTheEntryOutOfTheTotals()
    {
        var day = FoodDay.Create(Owner, Day);
        var entry = day.LogFood(null, Bread(), 60);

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
        Assert.Throws<ArgumentException>(() => NutritionTargets.Create(Owner, Day, 300, 100, 100, 50));

    [Fact]
    public void Targets_KeepTheirHistory_SoPastDaysKeepTheTargetsTheyHad()
    {
        var targets = NutritionTargets.Create(Owner, Day, 2500, 170, 300, 70);
        targets.Set(Day.AddDays(7), 2360, 175, 255, 65);

        Assert.Null(targets.On(Day.AddDays(-1)));
        Assert.Equal(2500, targets.On(Day.AddDays(6))!.Kcal);
        Assert.Equal(2360, targets.On(Day.AddDays(7))!.Kcal);
        Assert.Equal(2360, targets.Current.Kcal);

        // Setting again from an earlier day replaces what came after it.
        targets.Set(Day.AddDays(3), 2400, 170, 270, 70);
        Assert.Equal(2, targets.History.Count);
        Assert.Equal(2400, targets.On(Day.AddDays(10))!.Kcal);
    }

    [Fact]
    public void CheckIn_IsAnsweredOnce()
    {
        var checkIn = CheckIn.Create(Owner, new DateOnly(2026, 12, 7), DateTime.UtcNow,
            new CheckInSuggestion(2800, null, 2360, 175, 255, 65, false, false));
        checkIn.Skip(DateTime.UtcNow);

        Assert.Equal(CheckInStatus.Skipped, checkIn.Status);
        Assert.Throws<InvalidOperationException>(() => checkIn.Accept(DateTime.UtcNow));
    }

    [Fact]
    public void CheckIn_WeekStartsOnMonday() =>
        Assert.Throws<ArgumentException>(() => CheckIn.Create(Owner, new DateOnly(2026, 12, 6), DateTime.UtcNow,
            new CheckInSuggestion(2800, null, 2360, 175, 255, 65, false, false)));

    [Fact]
    public void Goal_ChangedAt_MovesOnlyWhenTheGoalOrRateChanges()
    {
        var start = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);
        var goal = NutritionGoal.Create(Owner, WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, start);

        goal.Change(WeightGoal.Lose, 0.5m, 2.0m, MacroSplit.LowFat, DayOfWeek.Friday, start.AddDays(3));
        Assert.Equal(start, goal.GoalChangedAt);

        goal.Change(WeightGoal.Maintain, 0.5m, 2.0m, MacroSplit.LowFat, DayOfWeek.Friday, start.AddDays(5));
        Assert.Equal(start.AddDays(5), goal.GoalChangedAt);
        Assert.Equal(0, goal.RatePct);
    }

    // ── Target weight (#193) ──────────────────────────────────────────────────

    private static readonly DateTime GoalSet = new(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData(29.9)]
    [InlineData(300.1)]
    public void Goal_TargetWeight_OutsideTheRange_IsRefused(double kg)
    {
        Assert.NotNull(NutritionGoal.Problem(WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, (decimal)kg));
        Assert.Throws<ArgumentException>(() =>
            NutritionGoal.Create(Owner, WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet, (decimal)kg));
    }

    [Fact]
    public void Goal_TargetWeight_IsKeptToATenthAndDroppedWhenMaintaining()
    {
        var goal = NutritionGoal.Create(Owner, WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet, 75.04m);
        Assert.Equal(75.0m, goal.TargetWeightKg);

        goal.Change(WeightGoal.Maintain, 0, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet.AddDays(1), 75m);
        Assert.Null(goal.TargetWeightKg);
    }

    [Fact]
    public void Goal_ChangingOnlyTheTarget_CountsAsAGoalChange()
    {
        var goal = NutritionGoal.Create(Owner, WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet, 75m);

        goal.Change(WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet.AddDays(2), 72m);

        Assert.Equal(GoalSet.AddDays(2), goal.GoalChangedAt);
    }

    [Theory]
    [InlineData(WeightGoal.Lose, 75.1, false)]
    [InlineData(WeightGoal.Lose, 75.0, true)]
    [InlineData(WeightGoal.Lose, 74.0, true)]
    [InlineData(WeightGoal.Gain, 74.9, false)]
    [InlineData(WeightGoal.Gain, 75.0, true)]
    public void Goal_HasReachedTarget_FollowsTheDirection(WeightGoal direction, double weightKg, bool reached)
    {
        var goal = NutritionGoal.Create(Owner, direction, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet, 75m);

        Assert.Equal(reached, goal.HasReachedTarget(weightKg));
    }

    [Fact]
    public void Goal_WithoutATarget_NeverReachesIt()
    {
        var goal = NutritionGoal.Create(Owner, WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, GoalSet);

        Assert.False(goal.HasReachedTarget(40));
    }
}
