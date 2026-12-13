using Bloom.Application.Nutrition;
using Bloom.Domain.Health;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Calories move with the day's steps (#133).</summary>
public sealed class StepTargetsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);

    private async Task<User> SeedUser(bool on, int days)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.UpdatePreferences(new PreferenceChanges { StepAdjustedTargets = on });
        await UserRepository.Save(user);
        await NutritionTargetsRepository.Save(NutritionTargets.Create(user.Id, Today.AddDays(-60), 2500, 160, 300, 70));
        for (var i = 1; i <= days; i++) await Steps(user, Today.AddDays(-i), 8000);
        await Steps(user, Today, 12500);
        return user;
    }

    private Task Steps(User user, DateOnly date, int count) => DailyActivityRepository.Save(DailyActivity.Create(
        user.Id, date, HealthDataSource.Manual, date.ToString("O"), count, null, null, null, null));

    private Task<GetNutritionTargetsOutput> On(User user) =>
        new GetNutritionTargets(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery([]))
            .Execute(new GetNutritionTargetsInput(Today));

    [Fact]
    public async Task A_day_with_extra_steps_gets_more_calories()
    {
        var output = await On(await SeedUser(on: true, days: 28));

        Assert.Equal(new StepAdjustmentData(140, 4500, false), output.Steps);
        Assert.Equal(2640, output.Targets!.Kcal);
    }

    [Fact]
    public async Task With_too_few_days_nothing_changes_and_it_says_so()
    {
        var output = await On(await SeedUser(on: true, days: 13));

        Assert.True(output.Steps!.NeedsData);
        Assert.Equal(2500, output.Targets!.Kcal);
    }

    [Fact]
    public async Task With_the_setting_off_nothing_changes()
    {
        var output = await On(await SeedUser(on: false, days: 28));

        Assert.Null(output.Steps);
        Assert.Equal(2500, output.Targets!.Kcal);
    }

    [Fact]
    public void Normal_days_add_up_to_nothing_and_big_days_are_capped()
    {
        int[] month = [.. Enumerable.Range(0, 28).Select(i => 8000 + (i % 7 - 3) * 500)];

        Assert.Equal(0, month.Sum(s => Expenditure.StepModifier(s, month, 80)!.Kcal));
        Assert.Equal(400, Expenditure.StepModifier(40000, month, 80)!.Kcal);
        Assert.Equal(-260, Expenditure.StepModifier(0, month, 80)!.Kcal);
    }
}
