using Bloom.Application.Predictions;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Predictions;

/// <summary>Critical speed and D′ (#325): the fit, what is missing, how steady it is, the backtest and the toggles.</summary>
public sealed class CriticalSpeedTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private static CsEffort Effort(string key, double distanceM, double seconds) => new(key, distanceM, seconds);

    [Fact]
    public void Two_efforts_give_the_line_through_them()
    {
        // 1000 m in 3:20 and 5000 m in 19:00: CS = 4000 m / 940 s, D' = 1000 - CS × 200.
        var fit = CriticalSpeed.Fit([Effort("1k", 1000, 200), Effort("5k", 5000, 1140)])!;

        Assert.Equal(4000d / 940, fit.CsMps, 9);
        Assert.Equal(1000 - 4000d / 940 * 200, fit.DPrimeM, 9);
        Assert.Null(fit.CsStdErrPct);
        Assert.True(fit.Provisional);
    }

    [Fact]
    public void Efforts_on_a_line_give_a_tiny_error_and_are_not_provisional()
    {
        // CS 4.2553 m/s, D' 149 m.
        var fit = CriticalSpeed.From([Effort("1k", 1000, 200), Effort("1mi", 1609.344, 343.2), Effort("3k", 3000, 670.6)]).Fit!;

        Assert.InRange(1000 / fit.CsMps, 234, 236);
        Assert.InRange(fit.DPrimeM, 145, 153);
        Assert.False(fit.Provisional);
    }

    [Fact]
    public void A_noisy_fit_is_provisional()
    {
        var fit = CriticalSpeed.From([Effort("a", 600, 120), Effort("b", 1000, 200), Effort("c", 1700, 400), Effort("d", 2400, 600), Effort("e", 3300, 900)]).Fit!;

        Assert.True(fit.CsStdErrPct > CriticalSpeed.MaxStdErrPct);
        Assert.True(fit.Provisional);
    }

    [Fact]
    public void Fewer_than_two_efforts_between_two_and_fifteen_minutes_say_what_is_missing()
    {
        // 5 km in 19 minutes is too long, 400 m too short.
        var result = CriticalSpeed.From([Effort("400m", 400, 70), Effort("1k", 1000, 200), Effort("5k", 5000, 1140)]);

        Assert.Null(result.Fit);
        Assert.Equal(CriticalSpeedGap.NeedsEfforts, result.Gap);
        Assert.Single(result.Used);
    }

    [Fact]
    public void A_longest_effort_under_twice_the_shortest_says_what_is_missing()
    {
        var result = CriticalSpeed.From([Effort("1k", 1000, 200), Effort("1mi", 1609.344, 330)]);

        Assert.Null(result.Fit);
        Assert.Equal(CriticalSpeedGap.NeedsSpread, result.Gap);
    }

    [Fact]
    public void Efforts_with_no_distance_above_critical_speed_do_not_fit()
    {
        // The same speed over every distance: D' is zero.
        var result = CriticalSpeed.From([Effort("1k", 1000, 250), Effort("3k", 3000, 750)]);

        Assert.Null(result.Fit);
        Assert.Equal(CriticalSpeedGap.NoFit, result.Gap);
    }

    private async Task Run(int daysAgo, params (string Key, double Seconds)[] efforts)
    {
        var at = Today.AddDays(-daysAgo).ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc);
        var route = ActivityRoute.CreateProcessed(_user.Id, EntityId.New<LoggedWorkoutId>(), "Outdoor Run", at, "hash", DateTime.UtcNow,
            RouteStats.Create(5000, 1500, 1500, null, null, null, null, null, null), "poly", RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
        route.SetBestEfforts(BestEfforts.Create(1, "Running", [.. efforts.Select(e => BestEffort.Create(e.Key, 0, 1, 0, 0, 5000, e.Seconds, 3, null))]));
        await ActivityRouteRepository.Save(route);
    }

    private async Task<GetCriticalSpeedOutput> Get(bool predictions = true, bool cardio = true)
    {
        if (!predictions) _user.UpdatePreferences(new PreferenceChanges { Predictions = false });
        if (!cardio) _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        await UserRepository.Save(_user);
        return await new GetCriticalSpeed(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetCriticalSpeedInput(Today));
    }

    [Fact]
    public async Task The_best_efforts_of_the_last_twelve_weeks_give_a_pace_and_a_d_prime()
    {
        await Run(10, ("1k", 200), ("1mi", 343.2), ("3k", 670.6));

        var output = await Get();

        Assert.Null(output.Gap);
        Assert.InRange(output.Data!.PaceSecondsPerKm, 234, 236);
        Assert.InRange(output.Data.DPrimeM, 145, 153);
        Assert.False(output.Data.Provisional);
        Assert.Equal(3, output.Used.Count);
    }

    [Fact]
    public async Task Without_enough_efforts_the_page_gets_what_is_missing()
    {
        await Run(10, ("1k", 200));

        var output = await Get();

        Assert.Null(output.Data);
        Assert.Equal("NeedsEfforts", output.Gap);
    }

    [Fact]
    public async Task Efforts_older_than_twelve_weeks_do_not_count()
    {
        await Run(100, ("1k", 200), ("1mi", 343.2), ("3k", 670.6));

        Assert.Equal("NeedsEfforts", (await Get()).Gap);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task With_predictions_or_cardio_off_nothing_is_worked_out(bool predictions, bool cardio)
    {
        await Run(10, ("1k", 200), ("1mi", 343.2), ("3k", 670.6));

        var output = await Get(predictions, cardio);

        Assert.Equal((null, null), (output.Data, output.Gap));
        Assert.Empty(output.Used);
    }

    [Fact]
    public async Task The_backtest_compares_critical_speed_with_riegel_on_the_persons_own_5k_records()
    {
        // Four 5 km runs, each a record, each after a run with 1 km, 1 mile and 3 km efforts and a 10 km: CS is steady, Riegel is off.
        var fiveK = new[] { 1160, 1150, 1145, 1140 };
        for (var i = 0; i < fiveK.Length; i++)
        {
            var prDay = 300 - i * 60;
            await Run(prDay + 20, ("1k", 200), ("1mi", 343.2), ("3k", 670.6));
            await Run(prDay + 15, ("10k", 2450));
            await Run(prDay, ("5k", fiveK[i]));
        }
        await UserRepository.Save(_user);
        var routes = await ActivityRouteRepository.BestEffortsOf(_user.Id, CancellationToken.None);

        var comparison = Assert.Single(CriticalSpeed.Backtest(routes, TimeZoneInfo.Utc));

        Assert.Equal(("5k", 3), (comparison.Key, comparison.Checks));
        Assert.True(comparison.CsMissPct < comparison.RiegelMissPct, $"{comparison.CsMissPct} vs {comparison.RiegelMissPct}");
    }

    [Fact]
    public async Task Without_enough_records_there_is_no_comparison()
    {
        await Run(30, ("1k", 200), ("1mi", 343.2), ("3k", 670.6));
        await Run(10, ("5k", 1140));
        var routes = await ActivityRouteRepository.BestEffortsOf(_user.Id, CancellationToken.None);

        Assert.Empty(CriticalSpeed.Backtest(routes, TimeZoneInfo.Utc));
    }
}
