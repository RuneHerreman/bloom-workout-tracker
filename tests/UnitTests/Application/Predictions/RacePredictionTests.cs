using Bloom.Application.Predictions;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Predictions;

/// <summary>Race times (#92): Riegel's formula, the personal exponent, how far it reaches, the backtest and the toggle.</summary>
public sealed class RacePredictionTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private Task Run(int daysAgo, params (string Key, double Seconds)[] efforts) => RunAt(Today.AddDays(-daysAgo).ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc), efforts);

    private async Task RunAt(DateTime startedAt, params (string Key, double Seconds)[] efforts)
    {
        var route = ActivityRoute.CreateProcessed(_user.Id, EntityId.New<LoggedWorkoutId>(), "Outdoor Run", startedAt, "hash", DateTime.UtcNow,
            RouteStats.Create(5000, 1500, 1500, null, null, null, null, null, null), "poly", RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
        route.SetBestEfforts(BestEfforts.Create(1, "Running", [.. efforts.Select(e => BestEffort.Create(e.Key, 0, 1, 0, 0, 5000, e.Seconds, 3, null))]));
        await ActivityRouteRepository.Save(route);
    }

    private async Task<RacePredictionsData?> Get()
    {
        await UserRepository.Save(_user);
        return (await new GetRacePredictions(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetRacePredictionsInput(Today))).Predictions;
    }

    private static RacePredictionData Race(RacePredictionsData p, string key) => p.Races.Single(r => r.Key == key);

    [Fact]
    public async Task A_5k_alone_predicts_the_10k_with_the_population_exponent()
    {
        await Run(10, ("1k", 270), ("5k", 1500));

        var p = (await Get())!;

        Assert.Equal((1.06, false), (p.Exponent, p.Personal));
        var tenK = Race(p, "10k");
        Assert.Equal(52 * 60 + 7, tenK.Seconds!.Value, 1.0);
        Assert.True(tenK.FastSeconds < tenK.Seconds && tenK.Seconds < tenK.SlowSeconds);
        Assert.Equal(("5 km", 1500.0, Today.AddDays(-10)), (tenK.FromLabel, tenK.FromSeconds, tenK.FromDate));
        Assert.Equal((null, 0), (p.TypicalErrorPct, p.Checks));
        // There's no other effort to predict the 5 km from.
        Assert.DoesNotContain(p.Races, r => r.Key == "5k");
    }

    [Fact]
    public async Task Efforts_at_5k_and_10k_give_a_personal_exponent_for_the_half()
    {
        await Run(20, ("5k", 1500));
        await Run(10, ("5k", 1600), ("10k", 3200));

        var p = (await Get())!;

        var exponent = Math.Log(3200 / 1500d) / Math.Log(2);
        Assert.True(p.Personal);
        Assert.Equal(exponent, p.Exponent, 0.001);
        var half = Race(p, "half");
        Assert.Equal(3200 * Math.Pow(2.10975, exponent), half.Seconds!.Value, 1.0);
        Assert.Equal("10 km", half.FromLabel);
    }

    [Fact]
    public async Task A_marathon_is_refused_with_a_5k_as_the_longest_effort()
    {
        await Run(10, ("5k", 1500));

        var p = (await Get())!;
        var marathon = Race(p, "marathon");
        Assert.Equal("10 km", Race(p, "half").NeededLabel);

        Assert.Equal((null, null, null, "Half marathon"), (marathon.Seconds, marathon.FastSeconds, marathon.SlowSeconds, marathon.NeededLabel));
    }

    [Fact]
    public async Task The_5k_inside_the_10k_and_times_that_werent_raced_give_no_exponent()
    {
        await Run(10, ("5k", 1500), ("10k", 3000));
        Assert.False((await Get())!.Personal);

        // A 5 km race and a jog: 1.38 would be nonsense.
        await Run(5, ("5k", 1150));
        Assert.Equal((1.06, false), (await Get() is { } p ? (p.Exponent, p.Personal) : default));
    }

    [Fact]
    public async Task Only_the_last_12_weeks_count()
    {
        await Run(100, ("5k", 1400));
        Assert.Null(await Get());
        await Run(80, ("5k", 1500));
        Assert.Equal(1500, Race((await Get())!, "10k").FromSeconds);
    }

    [Fact]
    public async Task It_is_checked_against_their_own_records()
    {
        // Every 10 km record is 2% slower than its 5 km says.
        await Run(330, ("10k", 4000));
        for (var i = 0; i < 4; i++)
        {
            var five = 1600 - i * 40;
            await Run(230 - i * 60, ("5k", five));
            await Run(220 - i * 60, ("10k", five * Math.Pow(2, 1.06) * 1.02));
        }

        var p = (await Get())!;

        // Four 10 km records from a 5 km, and three 5 km records from the 10 km before.
        Assert.Equal(7, p.Checks);
        Assert.InRange(p.TypicalErrorPct!.Value, 1, 3);
        var half = Race(p, "half");
        Assert.Equal(Math.Max(2, p.TypicalErrorPct.Value) / 100, half.SlowSeconds!.Value / half.Seconds!.Value - 1, 0.002);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task There_is_nothing_with_Predictions_or_Cardio_off(bool cardio, bool predictions)
    {
        await Run(10, ("5k", 1500));
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = cardio, Predictions = predictions });
        Assert.Null(await Get());
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = true, Predictions = true });
        Assert.NotNull(await Get());
    }

    [Fact]
    public async Task A_run_just_after_local_midnight_is_dated_on_the_local_day()
    {
        _user.SetTimeZone("Europe/Brussels");
        // 00:30 on 3 Dec in Brussels is 23:30 UTC on 2 Dec.
        await RunAt(new DateTime(2026, 12, 2, 23, 30, 0, DateTimeKind.Utc), ("5k", 1500));

        var tenK = Race((await Get())!, "10k");

        Assert.Equal(new DateOnly(2026, 12, 3), tenK.FromDate);
    }

    [Fact]
    public async Task Without_a_time_zone_days_are_UTC_days()
    {
        await RunAt(new DateTime(2026, 12, 2, 23, 30, 0, DateTimeKind.Utc), ("5k", 1500));

        var tenK = Race((await Get())!, "10k");

        Assert.Equal(new DateOnly(2026, 12, 2), tenK.FromDate);
    }
}
