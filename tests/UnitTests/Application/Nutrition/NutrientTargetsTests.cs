using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Nutrient targets (nutrients step 4): reference values for the person, and your own on top, dated.</summary>
public sealed class NutrientTargetsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);

    private async Task<User> SeedUser(Sex? sex = Sex.Male, bool targets = true)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (sex is { } s) user.SetSex(s);
        await UserRepository.Save(user);
        if (targets) await NutritionTargetsRepository.Save(NutritionTargets.Create(user.Id, Today.AddDays(-30), 2400, 150, 280, 80));
        return user;
    }

    private GetNutrientTargets Get(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id));
    private SetNutrientTargets Set(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), TimeProvider.System, CreateLogger<SetNutrientTargets>());

    private static NutrientTargetData Row(NutrientTargetsData d, string key) => d.Nutrients.Single(n => n.Key == key);

    [Fact]
    public void Reference_ShouldDependOnSexAgeWeightAndCalories()
    {
        var man = NutrientReference.For(new ReferenceProfile(36, Sex.Male, 80, 2400));
        var woman = NutrientReference.For(new ReferenceProfile(36, Sex.Female, 60, 2000));
        var older = NutrientReference.For(new ReferenceProfile(75, Sex.Female, 60, null));

        Assert.Equal(11m, man["iron"].Min);
        Assert.Equal(16m, woman["iron"].Min);
        Assert.Equal(11m, older["iron"].Min);                 // women 51+
        Assert.Equal(3000m, older["phosphorus"].Max);         // over 70
        Assert.Equal(26.7m, man["saturated"].Max);            // 10 % of 2400 kcal / 9
        Assert.Equal(3.12m, man["leucine"].Min);              // 39 mg/kg × 80 kg
        Assert.Equal(1m, man["b1_thiamine"].Min);             // 0.1 mg/MJ × 10.04 MJ
        Assert.Equal(1.1m, older["b1_thiamine"].Min);         // no calories: the US RDA
        Assert.False(older.ContainsKey("saturated"));         // no calories: no share of them
        Assert.Null(man["sodium"].Min);
        Assert.Equal(2000m, man["sodium"].Max);
        Assert.Equal("EFSA PRI, men; limit US UL", man["vitamin_c"].Basis);
    }

    [Fact]
    public void Reference_WithoutSex_ShouldTakeTheLowerValue()
    {
        var unknown = NutrientReference.For(new ReferenceProfile(36, null, null, null));

        Assert.Equal(95m, unknown["vitamin_c"].Min);
        Assert.Equal(300m, unknown["magnesium"].Min);
        Assert.False(unknown.ContainsKey("leucine"));          // no weight
    }

    [Fact]
    public async Task Get_ShouldGiveReferenceValues_AndSayWhatIsMissing()
    {
        var user = await SeedUser(sex: null);

        var data = (await Get(user).Execute(new GetNutrientTargetsInput(Today))).Targets!;

        Assert.True(data.SexMissing);
        Assert.True(data.HasCalorieTargets);
        var fibre = Row(data, "fibre");
        Assert.Equal((25m, (decimal?)null, "Reference"), (fibre.Min!.Value, fibre.Max, fibre.Source));
        Assert.DoesNotContain(data.Nutrients, n => n.Key is "energy" or "protein" or "carbs" or "fat");
    }

    [Fact]
    public async Task Set_ShouldOverrideFromToday_AndKeepEarlierDaysOnTheReference()
    {
        var user = await SeedUser();

        var saved = (await Set(user).Execute(new SetNutrientTargetsInput([
            new NutrientTargetChange("vitamin_c", 200, null, false),
            new NutrientTargetChange("caffeine", null, null, true),
        ]))).Targets!;

        Assert.Equal(("Custom", 200m, 110m), (Row(saved, "vitamin_c").Source, Row(saved, "vitamin_c").Min!.Value, Row(saved, "vitamin_c").ReferenceMin!.Value));
        Assert.Equal(("Off", (decimal?)null, (decimal?)null), (Row(saved, "caffeine").Source, Row(saved, "caffeine").Min, Row(saved, "caffeine").Max));

        var before = (await Get(user).Execute(new GetNutrientTargetsInput(Today.AddDays(-1)))).Targets!;
        Assert.Equal("Reference", Row(before, "vitamin_c").Source);

        // New calorie targets later keep your own nutrient targets.
        (await NutritionTargetsRepository.ForUser(user.Id))!.Set(Today.AddDays(1), 2200, 150, 240, 75);
        var after = (await Get(user).Execute(new GetNutrientTargetsInput(Today.AddDays(1)))).Targets!;
        Assert.Equal(200m, Row(after, "vitamin_c").Min);
    }

    [Theory]
    [InlineData("protein", 100, null)]   // the macros have their own targets
    [InlineData("vitamin_c", 300, 200)]  // goal above the limit
    [InlineData("vitamin_c", -1, null)]
    [InlineData("nope", 1, null)]
    public async Task Set_ShouldRefuseWhatIsNoTarget(string key, int? min, int? max)
    {
        var user = await SeedUser();
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Set(user).Execute(new SetNutrientTargetsInput([new NutrientTargetChange(key, min, max, false)])));
    }

    [Fact]
    public async Task Set_WithoutCalorieTargets_ShouldBeRefused()
    {
        var user = await SeedUser(targets: false);
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Set(user).Execute(new SetNutrientTargetsInput([new NutrientTargetChange("fibre", 30, null, false)])));
    }

    [Fact]
    public async Task SwitchedOff_ShouldReturnNothing()
    {
        var user = await SeedUser();
        user.UpdatePreferences(new PreferenceChanges { NutrientTargets = false });

        Assert.Null((await Get(user).Execute(new GetNutrientTargetsInput(Today))).Targets);
    }
}
