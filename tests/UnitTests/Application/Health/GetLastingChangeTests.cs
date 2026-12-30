using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>The one lasting change a graph marks (#397).</summary>
public sealed class GetLastingChangeTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 6, 30);
    private static readonly DateOnly Since = Today.AddDays(-30);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);
    }

    private async Task<LastingChangeData?> Get(LastingChangeMetric metric = LastingChangeMetric.RestingHr, DateOnly? from = null, DateOnly? to = null)
    {
        await UserRepository.Save(_user);
        return (await new GetLastingChange(UnitOfWork, StubCurrentUser.With(_user.Id), new Clock())
            .Execute(new GetLastingChangeInput(metric, from ?? Today.AddDays(-89), to ?? Today))).Change;
    }

    /// <param name="level">By day; null = no reading. One up, one down around it.</param>
    private async Task Heart(Func<DateOnly, int?> level, HealthDataSource source = HealthDataSource.Garmin, int days = 120)
    {
        for (var d = Today.AddDays(1 - days); d <= Today; d = d.AddDays(1))
            if (level(d) is { } bpm)
                await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, d, source, $"{source}-{d}", restingHr: bpm + d.DayNumber % 3 - 1, hrvRmssdMs: 200 - 2 * bpm + d.DayNumber % 3, respiratoryRate: bpm / 4m));
    }

    private static int? Moved(DateOnly d) => d < Since ? 58 : 52;

    [Fact]
    public async Task Says_since_when_and_the_average_before_and_after()
    {
        await Heart(Moved);

        Assert.Equal(new LastingChangeData(Since, 58, 52), await Get() is { } c ? c with { Before = Math.Round(c.Before), After = Math.Round(c.After) } : null);
        Assert.Equal(Since, (await Get(LastingChangeMetric.Hrv))!.Since);
        Assert.Equal((14.5, 13), ((await Get(LastingChangeMetric.RespiratoryRate))!.Before, (await Get(LastingChangeMetric.RespiratoryRate))!.After));
    }

    [Fact]
    public async Task Is_the_same_change_whatever_the_range_and_none_when_it_is_outside_it()
    {
        await Heart(Moved);

        var month = await Get(from: Since.AddDays(-2));
        Assert.Equal(await Get(), month);
        Assert.Null(await Get(from: Since.AddDays(1)));
        Assert.Null(await Get(to: Since.AddDays(-1)));
        Assert.Equal(month, await Get(to: Since));
    }

    [Fact]
    public async Task Marks_the_latest_of_two()
    {
        await Heart(d => d < Today.AddDays(-110) ? 64 : d < Since ? 58 : 50, days: 180);

        Assert.Equal(Since, (await Get(from: Today.AddDays(-170)))!.Since);
    }

    [Fact]
    public async Task A_shift_together_with_a_change_of_source_is_nothing()
    {
        await Heart(d => d < Since ? 58 : null, HealthDataSource.Fitbit);
        await Heart(d => d >= Since ? 52 : null, HealthDataSource.Garmin);

        Assert.Null(await Get());
    }

    [Fact]
    public async Task A_shift_of_the_source_that_the_graph_no_longer_shows_is_nothing()
    {
        await Heart(Moved, HealthDataSource.Fitbit);
        await Heart(d => d >= Since.AddDays(-20) ? 55 : null, HealthDataSource.Garmin);

        Assert.Null(await Get());
    }

    [Fact]
    public async Task Sick_days_are_not_used_on_either_side()
    {
        // Three weeks of flu, up to today.
        await Heart(d => d < Today.AddDays(-20) ? 55 : 66);
        Assert.NotNull(await Get());

        await SickPeriodRepository.Save(SickPeriod.Create(_user.Id, Today.AddDays(-20), null));
        Assert.Null(await Get());

        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = false });
        Assert.NotNull(await Get());
    }

    [Fact]
    public async Task Sleep_adds_up_a_night_and_its_nap()
    {
        for (var ago = 0; ago < 120; ago++)
        {
            var end = Today.AddDays(-ago).ToDateTime(new TimeOnly(7, 0), DateTimeKind.Utc);
            var asleep = (Today.AddDays(-ago) < Since ? 400 : 460) + ago % 3 * 10;
            await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"n{ago}", end.AddHours(-8), end, 0, asleep - 20));
            await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"p{ago}", end.AddHours(6), end.AddHours(7), 0, 20));
        }

        var change = await Get(LastingChangeMetric.Sleep);

        Assert.Equal(Since, change!.Since);
        Assert.Equal((410, 470), (Math.Round(change.Before), Math.Round(change.After)));
    }

    [Fact]
    public async Task Todays_steps_are_not_in_yet()
    {
        for (var ago = 0; ago < 100; ago++)
            await DailyActivityRepository.Save(DailyActivity.Create(_user.Id, Today.AddDays(-ago), HealthDataSource.Garmin, $"s{ago}", ago == 0 ? 40_000 : (ago <= 20 ? 12_000 : 6_000) + ago % 3 * 300));

        var change = await Get(LastingChangeMetric.Steps);

        Assert.Equal(Today.AddDays(-20), change!.Since);
        Assert.Equal(12_300, change.After, 50.0);
    }

    [Fact]
    public async Task Too_little_data_and_no_data_are_nothing()
    {
        Assert.Null(await Get());
        await Heart(d => d < Today.AddDays(-9) ? 58 : 50, days: 40);
        Assert.Null(await Get());
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Is_not_worked_out_with_the_setting_or_health_data_off(bool lastingChanges, bool healthData)
    {
        await Heart(Moved);
        _user.UpdatePreferences(new PreferenceChanges { LastingChanges = lastingChanges, HealthDataModule = healthData });

        Assert.Null(await Get());
    }

    [Fact]
    public async Task A_range_the_wrong_way_round_or_too_long_is_refused()
    {
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => Get(from: Today, to: Today.AddDays(-1)));
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => Get(from: Today.AddDays(-GetHealthData.MaxDays - 1)));
    }
}
