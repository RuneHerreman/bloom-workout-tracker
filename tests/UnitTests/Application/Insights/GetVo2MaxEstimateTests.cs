using Bloom.Application.Insights;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Insights;

/// <summary>VO2 max from runs (#211): Daniels–Gilbert, the 90-day window, which efforts count, the watch value and the toggle.</summary>
public sealed class GetVo2MaxEstimateTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private async Task<Guid> Activity(int daysAgo, string sport, params (string Key, double Metres, double Seconds)[] efforts)
    {
        var workout = EntityId.New<LoggedWorkoutId>();
        var route = ActivityRoute.CreateProcessed(_user.Id, workout, sport, Today.AddDays(-daysAgo).ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc), "hash", DateTime.UtcNow,
            RouteStats.Create(5000, 1500, 1500, null, null, null, null, null, null), "poly", RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
        route.SetBestEfforts(BestEfforts.Create(1, "Running", [.. efforts.Select(e => BestEffort.Create(e.Key, 0, 1, 0, 0, e.Metres, e.Seconds, 3, null))]));
        await ActivityRouteRepository.Save(route);
        return workout.Value;
    }

    private Task<Guid> Run5k(int daysAgo, double seconds) => Activity(daysAgo, "Outdoor Run", ("5k", 5000, seconds));

    private async Task<GetVo2MaxEstimateOutput> Get(PreferenceChanges? changes = null)
    {
        if (changes is not null) _user.UpdatePreferences(changes);
        await UserRepository.Save(_user);
        return await new GetVo2MaxEstimate(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetVo2MaxEstimateInput(Today));
    }

    [Fact]
    public async Task A_5k_in_25_minutes_gives_about_38_3_from_that_run()
    {
        var run = await Run5k(10, 1500);

        var e = (await Get()).Estimate!;

        Assert.Equal(38.3, e.Value);
        Assert.Equal((run, Today.AddDays(-10), "5 km", 1500.0), (e.WorkoutId, e.Date, e.Label, e.DurationS));
    }

    [Theory]
    [InlineData("Europe/Brussels", 9)]
    [InlineData(null, 10)]
    public async Task A_run_after_local_midnight_is_dated_on_the_persons_own_day(string? zone, int daysAgo)
    {
        _user.SetTimeZone(zone);
        // 23:30 UTC ten days ago is 00:30 nine days ago in Brussels (winter time).
        var workout = EntityId.New<LoggedWorkoutId>();
        var route = ActivityRoute.CreateProcessed(_user.Id, workout, "Outdoor Run", Today.AddDays(-10).ToDateTime(new TimeOnly(23, 30), DateTimeKind.Utc), "hash", DateTime.UtcNow,
            RouteStats.Create(5000, 1500, 1500, null, null, null, null, null, null), "poly", RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
        route.SetBestEfforts(BestEfforts.Create(1, "Running", [BestEffort.Create("5k", 0, 1, 0, 0, 5000, 1500, 3, null)]));
        await ActivityRouteRepository.Save(route);

        Assert.Equal(Today.AddDays(-daysAgo), (await Get()).Estimate!.Date);
    }

    [Fact]
    public async Task The_highest_of_the_last_90_days_counts_and_older_runs_do_not()
    {
        await Run5k(90, 1000);
        var fastest = await Run5k(89, 1400);
        await Run5k(1, 1600);

        Assert.Equal(fastest, (await Get()).Estimate!.WorkoutId);
    }

    [Fact]
    public async Task Efforts_under_3_km_and_rides_give_no_estimate()
    {
        await Activity(3, "Outdoor Run", ("400m", 400, 70), ("1k", 1000, 210));
        await Activity(2, "Road Cycling", ("power-20m", 9000, 1200), ("speed-60m", 30000, 3600));

        var o = await Get();

        Assert.Equal((true, false, null), (o.Enabled, o.HasWatchValue, o.Estimate));
    }

    [Fact]
    public async Task A_watch_value_in_the_window_takes_the_place_of_the_estimate()
    {
        await Run5k(10, 1500);
        await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today.AddDays(-89), HealthDataSource.GoogleHealth, "h", vo2Max: 45m));

        var o = await Get();

        Assert.Equal((true, true, null), (o.Enabled, o.HasWatchValue, o.Estimate));
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Off_means_no_estimate(bool setting, bool cardio)
    {
        await Run5k(10, 1500);

        var o = await Get(new PreferenceChanges { Vo2MaxEstimate = setting, CardioModule = cardio });

        Assert.Equal((false, null), (o.Enabled, o.Estimate));
    }
}
