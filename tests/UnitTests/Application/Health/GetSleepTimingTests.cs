using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>#323: the SRI and social jetlag for a person, and the toggles.</summary>
public sealed class GetSleepTimingTests : ApplicationTestBase
{
    // A Friday.
    private static readonly DateOnly Today = new(2026, 12, 18);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private async Task Night(DateOnly wakeDate, double bedHour, double hours = 8)
    {
        var bed = wakeDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(bedHour).AddMinutes(-60);
        await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.GoogleHealth, $"n-{wakeDate:yyyyMMdd}-{bedHour}", bed, bed.AddHours(hours), 60, (int)(hours * 60)));
    }

    private async Task<GetSleepTimingOutput> Get(bool sleepTiming = true, bool healthData = true)
    {
        if (!sleepTiming) _user.UpdatePreferences(new PreferenceChanges { SleepTiming = false });
        if (!healthData) _user.UpdatePreferences(new PreferenceChanges { HealthDataModule = false });
        await UserRepository.Save(_user);
        return await new GetSleepTiming(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetSleepTimingInput(Today));
    }

    [Fact]
    public async Task Regular_nights_give_a_hundred_a_trend_and_the_persons_own_mean()
    {
        for (var i = 0; i < 70; i++) await Night(Today.AddDays(-i), -1);

        var timing = (await Get()).Timing!;

        Assert.Equal(100, timing.Regularity.Sri);
        Assert.Equal(14, timing.Regularity.Trend.Count);
        Assert.Equal(100, timing.Regularity.Mean60);
        Assert.Equal(0, timing.SocialJetlag.Minutes);
    }

    [Fact]
    public async Task Too_few_nights_say_how_many_more_it_takes()
    {
        for (var i = 0; i < 3; i++) await Night(Today.AddDays(-i), -1);

        var regularity = (await Get()).Timing!.Regularity;

        Assert.Null(regularity.Sri);
        Assert.Equal(("NeedsNights", 3, 2), (regularity.Gap, regularity.Nights, regularity.NightsNeeded));
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task With_sleep_timing_or_health_data_off_nothing_is_worked_out(bool sleepTiming, bool healthData)
    {
        for (var i = 0; i < 20; i++) await Night(Today.AddDays(-i), -1);

        Assert.Null((await Get(sleepTiming, healthData)).Timing);
    }
}
