using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>More calories on training days, the same over the week (#130).</summary>
public sealed class TrainingDayTargetsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);

    // Four days a week over the last four weeks, today not trained yet.
    private readonly FakeTrainingDaysQuery _trained =
        new([.. Enumerable.Range(1, 28).Where(i => i % 7 is 1 or 2 or 4 or 5).Select(i => Today.AddDays(-i))]);

    private async Task<User> SeedUser(int activeDays = 3)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, activeDays, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        await NutritionTargetsRepository.Save(NutritionTargets.Create(user.Id, Today.AddDays(-30), 2500, 160, 300, 70));
        return user;
    }

    private Task<SetNutritionGoalOutput> SetGoal(User user, int? shift, DateOnly? from = null) =>
        new SetNutritionGoal(UnitOfWork, StubCurrentUser.With(user.Id), _trained, TimeProvider.System, CreateLogger<SetNutritionGoal>())
            .Execute(new SetNutritionGoalInput("Maintain", 0, 2m, "Balanced", "Monday", shift, from ?? Today));

    private async Task<NutritionTargetsData> On(User user, DateOnly date) =>
        (await new GetNutritionTargets(UnitOfWork, StubCurrentUser.With(user.Id), _trained).Execute(new GetNutritionTargetsInput(date))).Targets!;

    [Fact]
    public void Four_training_days_at_ten_percent_average_the_same_over_the_week()
    {
        var split = TrainingSplit.Create(10, 4);

        Assert.Equal(2750, split.Kcal(2500, trainingDay: true));
        Assert.Equal(2167, split.Kcal(2500, trainingDay: false));
        Assert.Equal(2500, (4 * 2750 + 3 * 2167) / 7.0, 0.5);
    }

    [Theory]
    [InlineData(5.5)]
    [InlineData(6.75)]
    public void Training_almost_every_day_shrinks_the_shift_so_rest_days_keep_three_quarters(double days)
    {
        var split = TrainingSplit.Create(20, (decimal)days);
        int training = split.Kcal(2400, true), rest = split.Kcal(2400, false);

        Assert.Equal(1800, rest);
        Assert.Equal(2400, (training * days + rest * (7 - days)) / 7, 1.0);
    }

    [Fact]
    public void Carbs_take_the_difference_and_fat_only_what_carbs_cant_give_up()
    {
        var balanced = DailyTargets.Create(Today, 2500, 160, 300, 70).WithTraining(TrainingSplit.Create(10, 4));
        Assert.Equal((2750, 160, 363, 70), Macros(balanced.ForDay(true)));
        Assert.Equal((2167, 160, 217, 70), Macros(balanced.ForDay(false)));

        var lowCarb = DailyTargets.Create(Today, 2500, 160, 20, 190).WithTraining(TrainingSplit.Create(10, 4));
        Assert.Equal((2167, 160, 0, 162), Macros(lowCarb.ForDay(false)));
    }

    private static (int, int, int, int) Macros(DailyTargets t) => (t.Kcal, t.ProteinG, t.CarbsG, t.FatG);

    [Fact]
    public async Task A_day_with_a_logged_workout_shows_training_targets_and_the_rest_show_rest_targets()
    {
        var user = await SeedUser();
        await SetGoal(user, 10);
        var resting = await On(user, Today);

        _trained.Days.Add(Today);
        var training = await On(user, Today);
        var strip = await new GetFoodDays(UnitOfWork, StubCurrentUser.With(user.Id), _trained).Execute(new GetFoodDaysInput(Today, 2));

        Assert.Equal(("Rest", 2167), (resting.DayKind, resting.Kcal));
        Assert.Equal(("Training", 2750, 2500), (training.DayKind, training.Kcal, training.Average!.Kcal));
        Assert.Equal([2750, 2167], strip.Days.Select(d => d.Targets!.Kcal));
    }

    [Theory]
    [InlineData("Europe/Brussels", "Europe/Brussels")]
    [InlineData(null, "UTC")]
    public async Task Training_days_are_counted_on_the_persons_own_clock(string? zone, string expected)
    {
        var user = await SeedUser();
        user.SetTimeZone(zone);
        await SetGoal(user, 10);

        await On(user, Today);

        Assert.Equal(expected, _trained.LastZone!.Id);
    }

    [Fact]
    public async Task Accepting_a_check_in_changes_both_and_averages_the_accepted_number()
    {
        var user = await SeedUser();
        await SetGoal(user, 10);
        var checkIn = CheckIn.Create(user.Id, Today, DateTime.UtcNow, new CheckInSuggestion(2700, 2500, 2400, 160, 280, 70, false, false));
        await CheckInRepository.Save(checkIn);

        var accepted = await new AcceptCheckIn(UnitOfWork, StubCurrentUser.With(user.Id), _trained, TimeProvider.System)
            .Execute(new AcceptCheckInInput(checkIn.Id.Value, Today, null));
        var rest = await On(user, Today);
        _trained.Days.Add(Today);
        var training = await On(user, Today);

        Assert.Equal(2400, accepted.Targets.Kcal);
        Assert.Equal((2640, 2080), (training.Kcal, rest.Kcal));
        Assert.Equal(2400, (4 * training.Kcal + 3 * rest.Kcal) / 7.0, 0.5);
    }

    [Fact]
    public async Task Same_every_day_is_as_before_and_leaving_it_out_keeps_the_choice()
    {
        var user = await SeedUser();
        Assert.Equal(0, (await SetGoal(user, null)).Goal.TrainingShiftPct);
        _trained.Days.Add(Today);
        Assert.Equal(new NutritionTargetsData(Today.AddDays(-30), 2500, 160, 300, 70), await On(user, Today));

        await SetGoal(user, 15);
        Assert.Equal(15, (await SetGoal(user, null)).Goal.TrainingShiftPct);
        await SetGoal(user, 0);
        Assert.Equal((2500, null), ((await On(user, Today)).Kcal, (await On(user, Today)).DayKind));
    }

    [Fact]
    public async Task Days_before_it_was_turned_on_keep_their_targets()
    {
        var user = await SeedUser();
        await SetGoal(user, 10);

        var trainedBefore = await On(user, Today.AddDays(-1));

        Assert.Equal((2500, null), (trainedBefore.Kcal, trainedBefore.DayKind));
    }

    [Fact]
    public async Task With_the_setting_off_every_day_shows_the_average()
    {
        var user = await SeedUser();
        await SetGoal(user, 10);
        user.UpdatePreferences(new PreferenceChanges { TrainingDayTargets = false });

        Assert.Equal((2500, null), ((await On(user, Today)).Kcal, (await On(user, Today)).DayKind));
    }

    [Fact]
    public async Task Without_recent_workouts_the_profile_says_how_often_you_train()
    {
        var user = await SeedUser(activeDays: 4);
        _trained.Days.Clear();
        await SetGoal(user, 10);

        Assert.Equal(2167, (await On(user, Today)).Kcal);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(21)]
    public async Task A_shift_out_of_range_is_refused(int shift)
    {
        var user = await SeedUser();
        await Assert.ThrowsAsync<InvalidNutritionException>(() => SetGoal(user, shift));
    }
}
