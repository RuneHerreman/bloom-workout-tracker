using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.GoogleHealth;

/// <summary>Heart rate borrowed from Google Health for activities that have a route but none of their own (#186).</summary>
public sealed class SubstituteHeartRateTests : ApplicationTestBase
{
    private static readonly DateTime Start = DateTime.UtcNow.AddHours(-5);
    private readonly FakeGoogleHealth _google = new();

    private SubstituteHeartRate Substitute() => new(TimeProvider.System, CreateLogger<SubstituteHeartRate>());

    private async Task<(User User, ActivitySourceConnection Conn)> Seed(PreferenceChanges? prefs = null)
    {
        var user = User.Create($"{Guid.NewGuid():N}@example.com", $"u{Guid.NewGuid():N}"[..12], "hash", "Alice", "Smith", 70m, 170, 3, new DateOnly(1990, 1, 1));
        if (prefs is not null) user.UpdatePreferences(prefs);
        await UserRepository.Save(user);
        return (user, GoogleConnection(user.Id, "hu", "token", "refresh", DateTime.UtcNow.AddHours(1)));
    }

    /// <summary>A 10-minute route with a clock (and own heart rate when <paramref name="ownHr"/>).</summary>
    private async Task<ActivityRoute> Route(User user, bool ownHr = false, DateTime? start = null)
    {
        var s = start ?? Start;
        int?[]? hr = ownHr ? [140, 142, 144, 146, 148] : null;
        var route = ActivityRoute.CreateProcessed(user.Id, EntityId.New<LoggedWorkoutId>(Guid.NewGuid()), "Run", s, "hash", DateTime.UtcNow,
            RouteStats.Create(2000, 600, 600, null, null, ownHr ? 144 : null, ownHr ? 148 : null, null, null, s), "poly",
            RouteStreams.Create([0, 500, 1000, 1500, 2000], [0, 150, 300, 450, 600], [50, 50.01, 50.02, 50.03, 50.04], [4, 4, 4, 4, 4], null, hr, null, null, null));
        await ActivityRouteRepository.Save(route);
        return route;
    }

    private void Samples(DateTime start, params int[] bpmEvery5s)
    {
        for (var i = 0; i < bpmEvery5s.Length; i++) _google.HeartRate.Add(new HeartRateSample(new DateTimeOffset(start, TimeSpan.Zero).AddSeconds(i * 5), bpmEvery5s[i]));
    }

    private void SamplesAcrossRoute(DateTime start) => Samples(start, [.. Enumerable.Range(0, 121).Select(i => 120 + i / 6)]);

    [Fact]
    public async Task A_route_without_heart_rate_gets_it_from_the_samples_inside_its_window_and_is_marked()
    {
        var (user, conn) = await Seed();
        var route = await Route(user);
        SamplesAcrossRoute(Start);
        Samples(Start.AddHours(-2), 200, 200); // outside the window: never asked for

        var count = await Substitute().Run(_google, conn, "token", UnitOfWork, default);

        Assert.Equal(1, count);
        Assert.Equal(HeartRateSource.GoogleHealth, route.HeartRateSource);
        Assert.All(route.Streams!.Hr!, h => Assert.InRange(h!.Value, 120, 140));
        Assert.Equal(route.Streams.Hr!.Max(), route.Stats!.MaxHr);
        Assert.NotNull(route.Stats.AvgHr);
        Assert.Null(route.ZoneTimes); // recounted from the new heart rate by the zone job
        var (from, to) = Assert.Single(_google.HeartRateRanges);
        Assert.Equal((Start, Start.AddSeconds(601)), (from.UtcDateTime, to.UtcDateTime)); // only this activity's window
    }

    [Fact]
    public async Task An_activitys_own_heart_rate_is_never_looked_up_or_overwritten()
    {
        var (user, conn) = await Seed();
        var route = await Route(user, ownHr: true);
        SamplesAcrossRoute(Start);

        Assert.Equal(0, await Substitute().Run(_google, conn, "token", UnitOfWork, default));

        Assert.Null(route.HeartRateSource);
        Assert.Equal(new int?[] { 140, 142, 144, 146, 148 }, route.Streams!.Hr);
        Assert.Empty(_google.HeartRateRanges);
        Assert.Throws<InvalidOperationException>(() => route.SubstituteHeartRate([100, 100, 100, 100, 100], HeartRateSource.GoogleHealth, DateTime.UtcNow));
    }

    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, false, true)]
    [InlineData(true, true, false)]
    public async Task Switched_off_means_no_request_and_nothing_stored(bool substitute, bool healthData, bool cardio)
    {
        var (user, conn) = await Seed(new PreferenceChanges { SubstituteHeartRate = substitute, HealthDataModule = healthData, CardioModule = cardio });
        var route = await Route(user);
        SamplesAcrossRoute(Start);

        Assert.Equal(0, await Substitute().Run(_google, conn, "token", UnitOfWork, default));

        Assert.Empty(_google.HeartRateRanges);
        Assert.Null(route.HeartRateSource);
        Assert.Null(route.Streams!.Hr);
    }

    [Fact]
    public async Task Turning_it_off_keeps_what_was_borrowed()
    {
        var (user, conn) = await Seed();
        var route = await Route(user);
        SamplesAcrossRoute(Start);
        await Substitute().Run(_google, conn, "token", UnitOfWork, default);

        user.UpdatePreferences(new PreferenceChanges { SubstituteHeartRate = false });
        await Substitute().Run(_google, conn, "token", UnitOfWork, default);

        Assert.Equal(HeartRateSource.GoogleHealth, route.HeartRateSource);
        Assert.NotNull(route.Streams!.Hr);
    }

    [Fact]
    public async Task Patchy_samples_leave_the_route_without_and_a_recent_one_is_retried_later()
    {
        var (user, conn) = await Seed();
        var route = await Route(user, start: DateTime.UtcNow.AddHours(-1));
        Samples(route.Stats!.StartedAtUtc!.Value, 130, 131, 132); // 10 s of a 10 minute run

        Assert.Equal(0, await Substitute().Run(_google, conn, "token", UnitOfWork, default));
        Assert.Null(route.HeartRateSource);
        Assert.Single(_google.HeartRateRanges);

        // Right away: not asked again.
        await Substitute().Run(_google, conn, "token", UnitOfWork, default);
        Assert.Single(_google.HeartRateRanges);
    }

    [Fact]
    public async Task An_old_route_without_samples_is_looked_up_once()
    {
        var (user, conn) = await Seed();
        await Route(user, start: DateTime.UtcNow.AddDays(-20));

        await Substitute().Run(_google, conn, "token", UnitOfWork, default);
        await Substitute().Run(_google, conn, "token", UnitOfWork, default);

        Assert.Single(_google.HeartRateRanges);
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
