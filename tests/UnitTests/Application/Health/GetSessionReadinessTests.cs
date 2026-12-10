using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

public sealed class GetSessionReadinessTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private static readonly PreferenceChanges On = new() { AdjustedWeightSuggestions = true, ReadinessCheckIn = PromptFrequency.Always };

    private async Task<User> SeedUser(PreferenceChanges? preferences = null)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.UpdatePreferences(preferences ?? On);
        await UserRepository.Save(user);
        return user;
    }

    private async Task Measurements(User user, bool hrvLow, bool rhrHigh)
    {
        for (var ago = 59; ago >= 0; ago--)
            await HeartMetricsRepository.Save(HeartMetrics.Create(user.Id, Today.AddDays(-ago), HealthDataSource.Oura, $"h{ago}",
                ago < 7 && rhrHigh ? 58 : 50, ago < 7 && hrvLow ? 48 : 57 + ago % 7));
    }

    /// <summary>Ten ordinary check-ins (19 of 25) on the days before.</summary>
    private async Task UsualCheckIns(User user)
    {
        for (var ago = 10; ago > 0; ago--)
            await WellnessCheckInRepository.Save(WellnessCheckIn.Create(user.Id, Today.AddDays(-ago), 2, 4, 2, 3, 4));
    }

    private Task CheckIn(User user, int fatigue, int sleep, int soreness, int stress, int mood) =>
        new SaveWellnessCheckIn(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new SaveWellnessCheckInInput(Today, fatigue, sleep, soreness, stress, mood));

    private Task<GetSessionReadinessOutput> Get(User user) =>
        new GetSessionReadiness(UnitOfWork, StubCurrentUser.With(user.Id), new ReadinessOptions()).Execute(new GetSessionReadinessInput(Today));

    [Fact]
    public async Task Skipping_the_check_in_leaves_only_the_measurements_to_go_by()
    {
        var user = await SeedUser();
        await UsualCheckIns(user);
        await Measurements(user, hrvLow: true, rhrHigh: true);

        var r = await Get(user);

        Assert.True(r.Low);
        Assert.False(r.CheckedIn);
        Assert.Equal(2, r.Reasons.Count);
        Assert.StartsWith("HRV is", r.Reasons[0]);
    }

    [Fact]
    public async Task Normal_readiness_holds_nothing_back_and_gives_no_reason()
    {
        var user = await SeedUser();
        await UsualCheckIns(user);
        await Measurements(user, hrvLow: false, rhrHigh: false);
        await CheckIn(user, 2, 4, 3, 3, 4);

        var r = await Get(user);

        Assert.False(r.Low);
        Assert.Empty(r.Reasons);
        Assert.True(r.CheckedIn);
    }

    [Fact]
    public async Task One_measurement_off_is_not_enough_on_its_own()
    {
        var user = await SeedUser();
        await Measurements(user, hrvLow: true, rhrHigh: false);
        Assert.False((await Get(user)).Low);
    }

    [Fact]
    public async Task A_check_in_clearly_below_normal_is_low_and_names_the_answers_and_the_measurement()
    {
        var user = await SeedUser();
        await UsualCheckIns(user);
        await Measurements(user, hrvLow: true, rhrHigh: false);
        await CheckIn(user, 3, 2, 4, 3, 4);

        var r = await Get(user);

        Assert.True(r.Low);
        Assert.StartsWith("HRV is", r.Reasons[0]);
        Assert.Equal("Your check-in is well below your usual (14 of 25, normally about 19): sleep quality 2/5, soreness 4/5, fatigue 3/5.", r.Reasons[1]);
    }

    [Fact]
    public async Task A_bad_check_in_without_earlier_ones_has_no_norm_to_be_below()
    {
        var user = await SeedUser();
        await CheckIn(user, 5, 1, 5, 5, 1);
        Assert.False((await Get(user)).Low);
    }

    [Fact]
    public async Task A_second_check_in_on_a_day_replaces_the_first()
    {
        var user = await SeedUser();
        await CheckIn(user, 5, 1, 5, 5, 1);
        await CheckIn(user, 1, 5, 1, 1, 5);

        Assert.Equal(25, Assert.Single(await WellnessCheckInRepository.ForUser(user.Id, Today, Today)).Score);
    }

    public static TheoryData<PreferenceChanges> Off => new()
    {
        new PreferenceChanges { AdjustedWeightSuggestions = false, ReadinessCheckIn = PromptFrequency.Never },
        new PreferenceChanges { AdjustedWeightSuggestions = true, ReadinessCheckIn = PromptFrequency.Never, HealthDataModule = false },
        new PreferenceChanges { AdjustedWeightSuggestions = true, ReadinessCheckIn = PromptFrequency.Always, TrainingScienceModule = false },
    };

    [Theory]
    [MemberData(nameof(Off))]
    public async Task Switched_off_it_says_nothing_and_keeps_the_data(PreferenceChanges off)
    {
        var user = await SeedUser();
        await UsualCheckIns(user);
        await Measurements(user, hrvLow: true, rhrHigh: true);
        await CheckIn(user, 5, 1, 5, 5, 1);
        user.UpdatePreferences(off);

        var r = await Get(user);

        Assert.False(r.Low);
        Assert.Empty(r.Reasons);
        Assert.False(r.CheckedIn);
        await Assert.ThrowsAsync<HealthDataOffException>(() => CheckIn(user, 1, 5, 1, 1, 5));
        Assert.Equal(11, (await WellnessCheckInRepository.ForUser(user.Id, Today.AddDays(-60), Today)).Count);
    }

    [Fact]
    public async Task Answers_outside_1_to_5_are_refused()
    {
        var user = await SeedUser();
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => CheckIn(user, 0, 3, 3, 3, 3));
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => CheckIn(user, 3, 3, 3, 3, 6));
    }
}
