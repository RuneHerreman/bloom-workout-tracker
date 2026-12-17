using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Application.Routes;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.GoogleHealth;

/// <summary>
/// Heart rate for activities with a route, borrowed from the heart rate Bloom stored from the watch: replacing a missing
/// or unusable one, and (when asked) filling the gaps in a good one (#186).
/// </summary>
public sealed class SubstituteHeartRateTests : ApplicationTestBase
{
    // Mid-day, so the five-point route never crosses midnight.
    private static readonly DateTime Start = DateTime.UtcNow.Date.AddDays(-1).AddHours(12);

    private SubstituteHeartRate Substitute() => new(TimeProvider.System, CreateLogger<SubstituteHeartRate>());
    private Task<int> Run(User user) => Substitute().Run(user.Id, UnitOfWork, default);

    private async Task<User> Seed(PreferenceChanges? prefs = null)
    {
        var user = User.Create($"{Guid.NewGuid():N}@example.com", $"u{Guid.NewGuid():N}"[..12], "hash", "Alice", "Smith", 70m, 170, 3, new DateOnly(1990, 1, 1));
        if (prefs is not null) user.UpdatePreferences(prefs);
        await UserRepository.Save(user);
        return user;
    }

    /// <summary>A 10-minute route, five points 150 s apart, with <paramref name="hr"/> as its own heart rate.</summary>
    private async Task<ActivityRoute> Route(User user, int?[]? hr = null, DateTime? start = null, LoggedWorkoutId? workout = null)
    {
        var s = start ?? Start;
        var readings = hr?.Where(HeartRateQuality.IsReading).Select(h => h!.Value).ToList() ?? [];
        var route = ActivityRoute.CreateProcessed(user.Id, workout ?? EntityId.New<LoggedWorkoutId>(Guid.NewGuid()), "Run", s, "hash", DateTime.UtcNow,
            RouteStats.Create(2000, 600, 600, null, null, readings.Count > 0 ? readings.Average() : null, readings.Count > 0 ? readings.Max() : null, null, null, s), "poly",
            RouteStreams.Create([0, 500, 1000, 1500, 2000], [0, 150, 300, 450, 600], [50, 50.01, 50.02, 50.03, 50.04], [4, 4, 4, 4, 4], null, hr, null, null, null));
        await ActivityRouteRepository.Save(route);
        return route;
    }

    /// <summary>Stored watch samples every 5 s from <paramref name="start"/>.</summary>
    private async Task Stored(User user, DateTime start, params int[] bpm)
    {
        var offset = (int)(start - start.Date).TotalSeconds;
        await HeartRateDayRepository.Save(HeartRateDay.Create(user.Id, DateOnly.FromDateTime(start), HealthDataSource.GoogleHealth,
            HeartRateSamples.Create([.. bpm.Select((_, i) => offset + i * 5)], bpm)));
    }

    private Task StoredAcrossRoute(User user, DateTime? start = null) =>
        Stored(user, start ?? Start, [.. Enumerable.Range(0, 121).Select(i => 120 + i / 6)]);

    [Fact]
    public async Task A_route_without_heart_rate_gets_the_stored_samples_of_its_window_and_is_marked()
    {
        var user = await Seed();
        var route = await Route(user);
        await StoredAcrossRoute(user);

        Assert.Equal(1, await Run(user));

        Assert.Equal(HeartRateSource.GoogleHealth, route.HeartRateSource);
        Assert.All(route.Streams!.Hr!, h => Assert.InRange(h!.Value, 120, 140));
        Assert.Equal(route.Streams.Hr!.Max(), route.Stats!.MaxHr);
        Assert.Null(route.ZoneTimes); // recounted from the new heart rate by the zone job
    }

    [Fact]
    public async Task An_old_route_gets_it_too()
    {
        var user = await Seed();
        var start = Start.AddDays(-400);
        var route = await Route(user, start: start);
        await StoredAcrossRoute(user, start);

        Assert.Equal(1, await Run(user));
        Assert.Equal(HeartRateSource.GoogleHealth, route.HeartRateSource);
    }

    [Theory]
    [InlineData(new[] { 0, 0, 0, 0, 0 })]          // a strap that reports zeros
    [InlineData(new[] { 150, 150, 150, 150, 150 })] // stuck
    [InlineData(new[] { 0, 0, 0, 140, 150 })]       // mostly gaps
    public async Task Unusable_own_heart_rate_is_replaced(int[] own)
    {
        var user = await Seed();
        var route = await Route(user, [.. own.Select(h => (int?)h)]);
        await StoredAcrossRoute(user);

        Assert.Equal(1, await Run(user));

        Assert.Equal(HeartRateSource.GoogleHealth, route.HeartRateSource);
        Assert.All(route.Streams!.Hr!, h => Assert.InRange(h!.Value, 120, 140));
    }

    [Fact]
    public async Task Good_own_heart_rate_is_never_replaced_or_looked_at_again()
    {
        var user = await Seed();
        var route = await Route(user, [140, 142, 144, 146, 148]);
        await StoredAcrossRoute(user);

        Assert.Equal(0, await Run(user));

        Assert.Null(route.HeartRateSource);
        Assert.Equal(new int?[] { 140, 142, 144, 146, 148 }, route.Streams!.Hr);
        Assert.Empty(await ActivityRouteRepository.NeedingHeartRate(user.Id, DateTime.UtcNow.AddYears(1), 10));
        Assert.Throws<InvalidOperationException>(() => route.SubstituteHeartRate([100, 100, 100, 100, 100], HeartRateSource.GoogleHealth, DateTime.UtcNow));
    }

    [Fact]
    public async Task Gaps_are_left_alone_by_default_and_filled_and_marked_when_switched_on()
    {
        var user = await Seed();
        var route = await Route(user, [140, null, 144, 0, 148]);
        await StoredAcrossRoute(user);

        Assert.Equal(0, await Run(user));
        Assert.Equal(new int?[] { 140, null, 144, 0, 148 }, route.Streams!.Hr);

        user.UpdatePreferences(new PreferenceChanges { FillHeartRateGaps = true });
        route.MarkHeartRateLookedUp(DateTime.UtcNow.AddDays(-1)); // the retry window has passed
        Assert.Equal(1, await Run(user));

        Assert.Null(route.HeartRateSource); // still the file's own heart rate
        Assert.Equal(new[] { false, true, false, true, false }, route.Streams!.HrFilled);
        Assert.Equal((140, 144, 148), (route.Streams.Hr![0], route.Streams.Hr[2], route.Streams.Hr[4]));
        Assert.InRange(route.Streams.Hr[1]!.Value, 120, 140);
    }

    [Fact]
    public async Task Filled_gaps_can_be_taken_out_and_one_activity_can_say_no()
    {
        var user = await Seed(new PreferenceChanges { FillHeartRateGaps = true });
        var route = await Route(user, [140, null, 144, null, 148]);
        await StoredAcrossRoute(user);
        await Run(user);

        route.ChooseHeartRateGapFill(false);
        route.UnfillHeartRateGaps();
        route.MarkHeartRateLookedUp(DateTime.UtcNow.AddDays(-1));
        await Run(user);

        Assert.Equal(new int?[] { 140, null, 144, null, 148 }, route.Streams!.Hr);
        Assert.Null(route.Streams.HrFilled);
        Assert.Equal(148, route.Stats!.MaxHr);
    }

    [Fact]
    public async Task A_recording_apps_heart_rate_is_kept_however_little_there_is_and_its_holes_are_filled_by_itself()
    {
        var user = await Seed(); // gap filling is off: an imported activity doesn't need it
        var workout = LoggedWorkout.Create(user.Id, "Ride", [], externalId: "strava:1");
        await LoggedWorkoutRepository.Save(workout);
        var route = await Route(user, [null, null, null, 140, 152], workout: workout.Id);
        await StoredAcrossRoute(user);

        Assert.Equal(1, await Run(user));

        Assert.Null(route.HeartRateSource);
        Assert.Equal(new[] { true, true, true, false, false }, route.Streams!.HrFilled);
        Assert.Equal((140, 152), (route.Streams.Hr![3], route.Streams.Hr[4]));
    }

    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, false, true)]
    [InlineData(true, true, false)]
    public async Task Switched_off_means_nothing_stored(bool substitute, bool healthData, bool cardio)
    {
        var user = await Seed(new PreferenceChanges { SubstituteHeartRate = substitute, HealthDataModule = healthData, CardioModule = cardio });
        var route = await Route(user);
        await StoredAcrossRoute(user);

        Assert.Equal(0, await Run(user));

        Assert.Null(route.HeartRateSource);
        Assert.Null(route.Streams!.Hr);
    }

    [Fact]
    public async Task Turning_it_off_keeps_what_was_borrowed()
    {
        var user = await Seed();
        var route = await Route(user);
        await StoredAcrossRoute(user);
        await Run(user);

        user.UpdatePreferences(new PreferenceChanges { SubstituteHeartRate = false });
        await Run(user);

        Assert.Equal(HeartRateSource.GoogleHealth, route.HeartRateSource);
        Assert.NotNull(route.Streams!.Hr);
    }

    [Fact]
    public async Task Patchy_samples_leave_a_route_without_and_a_recent_one_waits_before_it_is_looked_at_again()
    {
        var user = await Seed();
        var start = DateTime.UtcNow.AddHours(-1);
        var route = await Route(user, start: start);
        await Stored(user, start, 130, 131, 132); // 10 s of a 10 minute run

        Assert.Equal(0, await Run(user));
        Assert.Null(route.HeartRateSource);
        Assert.Empty(await ActivityRouteRepository.NeedingHeartRate(user.Id, DateTime.UtcNow.AddHours(-6), 10)); // not right away
        Assert.Single(await ActivityRouteRepository.NeedingHeartRate(user.Id, DateTime.UtcNow.AddHours(1), 10));  // later, yes
    }

    [Fact]
    public async Task One_activity_can_be_switched_to_filled_and_back_whatever_the_setting()
    {
        var user = await Seed(); // fill gaps: off
        var route = await Route(user, [140, null, 144, null, 148]);
        await StoredAcrossRoute(user);
        var useCase = new SetRouteHeartRateGapFill(UnitOfWork, StubCurrentUser.With(user.Id), TimeProvider.System);
        var workout = route.LoggedWorkoutId.Value;

        var on = await useCase.Execute(new SetRouteHeartRateGapFillInput(workout, true));
        Assert.Equal(2, on.FilledPoints);
        Assert.True(route.HeartRateGapFill);

        var off = await useCase.Execute(new SetRouteHeartRateGapFillInput(workout, false));
        Assert.Equal(0, off.FilledPoints);
        Assert.Equal(new int?[] { 140, null, 144, null, 148 }, route.Streams!.Hr);
        await Assert.ThrowsAsync<RouteNotFoundException>(() =>
            new SetRouteHeartRateGapFill(UnitOfWork, StubCurrentUser.Random(), TimeProvider.System).Execute(new SetRouteHeartRateGapFillInput(workout, true)));
    }

    [Fact]
    public void Samples_are_matched_to_the_nearest_track_point_within_the_tolerance()
    {
        var streams = RouteStreams.Create([0, 100, 200], [0, 60, 120], [1, 1, 1], [1, 1, 1], null, null, null, null, null);
        var samples = new[] { new HeartRateSample(new DateTimeOffset(Start, TimeSpan.Zero), 100), new HeartRateSample(new DateTimeOffset(Start, TimeSpan.Zero).AddSeconds(58), 150) };

        var aligned = HealthMapping.AlignHeartRate(streams, Start, samples);

        Assert.Equal(new int?[] { 100, 150, null }, aligned); // two of three covered: enough
        Assert.Null(HealthMapping.AlignHeartRate(streams, Start, [samples[0]])); // one of three: too little
        Assert.Null(HealthMapping.AlignHeartRate(streams, Start, []));
    }
}
