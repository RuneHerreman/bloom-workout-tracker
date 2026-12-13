using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Application.Users;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Routes;

/// <summary>Heart-rate zones and time in zone (#51): counting, recounting after an edit, the toggle and the reads.</summary>
public sealed class ZoneTimeTests : ApplicationTestBase
{
    private readonly User _user = User.Create("runner@example.com", "runner", "hash", "Ru", "Nner", 70m, 180, 4, new DateOnly(1990, 1, 1));
    private Exercise _run = null!;

    private static readonly HeartRateZones Zones190 = HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null);

    private async Task Seed()
    {
        await UserRepository.Save(_user);
        _run = Exercise.Create("Outdoor Run", "Out and about.", ExerciseType.Cardio, ["Legs"]);
        await ExerciseRepository.Save(_run);
    }

    private async Task<LoggedWorkout> Workout(string? gpx, DateTime? at = null)
    {
        var workout = LoggedWorkout.Create(_user.Id, "Run",
            [LoggedExercise.Create(_run.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(30), 5m, Bloom.Domain.LoggedWorkouts.ValueObjects.DistanceUnit.Km)], gpx)],
            loggedAt: at ?? new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    private BackfillRoutes Backfill() => new(UnitOfWork, Routes, CreateLogger<BackfillRoutes>());
    private RecalculateZoneTimes Recount() => new(UnitOfWork, Now, CreateLogger<RecalculateZoneTimes>());
    private async Task<ActivityRoute> RouteOf(LoggedWorkout w) => (await ActivityRouteRepository.ByWorkout(w.Id)).Value;
    private static Guid Id(LoggedWorkout w) => w.Id.Value;

    // ── Counting ─────────────────────────────────────────────────────────────

    [Fact]
    public async Task Time_in_zone_adds_up_to_moving_time()
    {
        await Seed();
        await Workout(RouteAnalyzerTests.Fixture);
        await Backfill().Process(10, CancellationToken.None);
        var route = ActivityRouteRepository.All.Single();

        var times = ZoneTimeCalculator.Calculate(route.Streams!, route.Stats!, Zones190);

        Assert.Equal(5, times.Seconds.Length);
        Assert.Equal(route.Stats!.MovingSeconds!.Value, times.Seconds.Sum(), 1);
        Assert.Equal("114-133-152-171", times.Fingerprint);
        // The fixture run averages 147 bpm and peaks at 178: it spends time in zone 3 and zone 4 (and some above).
        Assert.True(times.Seconds[2] > 0);
        Assert.True(times.Seconds[1] + times.Seconds[2] + times.Seconds[3] > times.Seconds[0] + times.Seconds[4]);
    }

    [Fact]
    public async Task Stopped_time_is_not_counted()
    {
        await Seed();
        await Workout(RouteAnalyzerTests.Fixture);
        await Backfill().Process(10, CancellationToken.None);
        var route = ActivityRouteRepository.All.Single();

        var times = ZoneTimeCalculator.Calculate(route.Streams!, route.Stats!, Zones190);

        Assert.True(times.Seconds.Sum() < route.Stats!.ElapsedSeconds!.Value);
    }

    [Fact]
    public async Task A_route_without_heart_rate_has_nothing_to_count()
    {
        await Seed();
        const string noHr = "<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"><time>2026-05-03T07:00:00Z</time></trkpt><trkpt lat=\"50.001\" lon=\"4\"><time>2026-05-03T07:01:00Z</time></trkpt></trkseg></trk></gpx>";
        await Workout(noHr);
        await Backfill().Process(10, CancellationToken.None);
        var route = ActivityRouteRepository.All.Single();

        Assert.True(ZoneTimeCalculator.Calculate(route.Streams!, route.Stats!, Zones190).IsEmpty);
    }

    // ── Saving zones ─────────────────────────────────────────────────────────

    /// <summary>10 Dec 2026: the runner (born 1 Jan 1990) is 36, so the age estimate is 208 − 0.7 × 36 = 183.</summary>
    private static readonly TimeProvider Now = new FixedTime(new DateTimeOffset(2026, 12, 10, 12, 0, 0, TimeSpan.Zero));
    private static readonly DateOnly Today = new(2026, 12, 10);

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private UpdateHeartRateZones Update() => new(UnitOfWork, StubCurrentUser.With(_user.Id), Now, CreateLogger<UpdateHeartRateZones>());
    private RefreshAutomaticZones Refresh() => new(UnitOfWork, Now, CreateLogger<RefreshAutomaticZones>());

    private async Task RestingHr(params (int DaysAgo, int Bpm)[] readings)
    {
        foreach (var (days, bpm) in readings)
            await HeartMetricsRepository.Save(Bloom.Domain.Health.HeartMetrics.Create(_user.Id, Today.AddDays(-days),
                Bloom.Domain.Health.HealthDataSource.Manual, $"r{days}", restingHr: bpm));
    }

    [Fact]
    public async Task Saving_max_hr_190_calculates_and_returns_the_five_zones()
    {
        await Seed();

        var output = await Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.MaxHr, 190, null, null, null));

        Assert.Equal([114, 133, 152, 171], output.Zones.UpperBounds);
        Assert.Equal([114, 133, 152, 171], _user.HeartRateZones!.UpperBounds);
    }

    [Fact]
    public async Task Invalid_zones_are_rejected_as_a_bad_request_and_nothing_is_saved()
    {
        await Seed();

        await Assert.ThrowsAsync<BloomGeneralException>(() =>
            Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.HeartRateReserve, 190, null, null, null)));
        await Assert.ThrowsAsync<BloomGeneralException>(() =>
            Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.MaxHr, 190, null, null, [150, 140, 160, 170])));
        Assert.Null(_user.HeartRateZones);
    }

    [Fact]
    public async Task Clearing_your_own_zones_goes_back_to_automatic_ones()
    {
        await Seed();
        await Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.MaxHr, 190, null, null, null));

        await new ClearHeartRateZones(UnitOfWork, StubCurrentUser.With(_user.Id), Now, CreateLogger<ClearHeartRateZones>())
            .Execute(new ClearHeartRateZonesInput());

        Assert.Equal(HeartRateZoneMethod.Automatic, _user.HeartRateZones!.Method);
        Assert.Equal(183, _user.HeartRateZones.MaxHr);
    }

    [Fact]
    public async Task Choosing_automatic_works_the_figures_out_and_ignores_any_sent()
    {
        await Seed();
        await RestingHr((1, 50));

        var output = await Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.Automatic, 150, 70, null, null));

        // A share of max (183 × 0.6, 0.7, 0.8, 0.9); the resting rate is kept but doesn't move them.
        Assert.Equal(HeartRateZoneMethod.Automatic, output.Zones.Method);
        Assert.Equal(183, output.Zones.MaxHr);
        Assert.Equal(50, output.Zones.RestingHr);
        Assert.Equal([110, 128, 146, 165], output.Zones.UpperBounds);
    }

    [Fact]
    public async Task The_read_shows_the_automatic_figures_from_age_and_the_median_resting_hr()
    {
        await Seed();
        await Workout(RouteAnalyzerTests.Fixture); // one activity peaking at 178: below the age estimate, and unconfirmed
        await Backfill().Process(10, CancellationToken.None);
        await RestingHr((1, 52), (2, 48), (3, 50), (200, 80));

        var output = await new GetHeartRateZones(UnitOfWork, StubCurrentUser.With(_user.Id), Now).Execute(new GetHeartRateZonesInput());

        Assert.Null(output.Zones);
        Assert.Equal(183, output.Automatic.MaxHr);
        Assert.Equal(MaxHrSource.Age, output.Automatic.MaxHrSource);
        Assert.Null(output.Automatic.MaxHrOn);
        Assert.Equal(50, output.Automatic.RestingHr); // the 200-day-old reading is outside the window
    }

    // ── Automatic zones in the background ────────────────────────────────────

    [Fact]
    public async Task Users_without_zones_get_automatic_ones_and_a_second_run_changes_nothing()
    {
        await Seed();

        Assert.Equal(1, await Refresh().Process(CancellationToken.None));
        Assert.Equal(HeartRateZoneMethod.Automatic, _user.HeartRateZones!.Method);
        Assert.Equal([110, 128, 146, 165], _user.HeartRateZones.UpperBounds); // 60–90 % of 183
        Assert.Equal(0, await Refresh().Process(CancellationToken.None));
    }

    [Fact]
    public async Task Automatic_zones_follow_a_new_resting_heart_rate_but_your_own_zones_are_left_alone()
    {
        await Seed();
        await Refresh().Process(CancellationToken.None);
        await RestingHr((1, 50));

        Assert.Equal(1, await Refresh().Process(CancellationToken.None));
        Assert.Equal(50, _user.HeartRateZones!.RestingHr);

        await Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.MaxHr, 190, null, null, null));
        await RestingHr((2, 60));
        Assert.Equal(0, await Refresh().Process(CancellationToken.None));
        Assert.Equal([114, 133, 152, 171], _user.HeartRateZones!.UpperBounds);
    }

    [Fact]
    public async Task With_cardio_off_no_zones_are_worked_out()
    {
        await Seed();
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        Assert.Equal(0, await Refresh().Process(CancellationToken.None));
        Assert.Null(_user.HeartRateZones);
    }

    // ── Recounting ───────────────────────────────────────────────────────────

    [Fact]
    public async Task A_new_workout_is_counted_when_it_is_saved()
    {
        await Seed();
        _user.SetHeartRateZones(Zones190);
        var creator = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        var created = await creator.Execute(new CreateLoggedWorkoutInput("Run",
            [new LoggedExerciseInput(_run.Id.Value, 0, [new LoggedSetInput("Cardio", 0, TimeSpan.FromHours(1), 10m, "Km", null, null, null, null)], RouteAnalyzerTests.Fixture)],
            LoggedAt: new DateTime(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc)));

        var route = (await ActivityRouteRepository.ByWorkout(EntityId.New<LoggedWorkoutId>(created.LoggedWorkoutId))).Value;
        Assert.Equal("114-133-152-171", route.ZoneTimes!.Fingerprint);
    }

    [Fact]
    public async Task Changing_the_zones_recounts_every_activity_and_a_second_run_does_nothing()
    {
        await Seed();
        var workouts = new List<LoggedWorkout>();
        for (var i = 0; i < 30; i++) workouts.Add(await Workout(RouteAnalyzerTests.Fixture, new DateTime(2026, 1, 1).AddDays(i)));
        await Backfill().Process(100, CancellationToken.None);
        await Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.MaxHr, 190, null, null, null));

        Assert.Equal(30, await Recount().Process(1000, CancellationToken.None));
        Assert.All(ActivityRouteRepository.All, r => Assert.Equal("114-133-152-171", r.ZoneTimes!.Fingerprint));
        Assert.Equal(0, await Recount().Process(1000, CancellationToken.None));

        await Update().Execute(new UpdateHeartRateZonesInput(HeartRateZoneMethod.Lthr, null, null, 170, null));
        var before = ActivityRouteRepository.All.First().ZoneTimes!.Seconds.ToArray();

        Assert.Equal(30, await Recount().Process(1000, CancellationToken.None));
        Assert.All(ActivityRouteRepository.All, r => Assert.Equal("145-153-162-170", r.ZoneTimes!.Fingerprint));
        Assert.NotEqual(before, ActivityRouteRepository.All.First().ZoneTimes!.Seconds);
    }

    [Fact]
    public async Task The_recount_works_in_bounded_runs()
    {
        await Seed();
        for (var i = 0; i < 12; i++) await Workout(RouteAnalyzerTests.Fixture, new DateTime(2026, 1, 1).AddDays(i));
        await Backfill().Process(100, CancellationToken.None);
        _user.SetHeartRateZones(Zones190);

        await Recount().Process(5, CancellationToken.None);
        Assert.Equal(5, ActivityRouteRepository.All.Count(r => r.ZoneTimes is not null));
        await Recount().Process(5, CancellationToken.None);
        await Recount().Process(5, CancellationToken.None);
        Assert.All(ActivityRouteRepository.All, r => Assert.NotNull(r.ZoneTimes));
    }

    [Fact]
    public async Task With_nothing_saved_yet_activities_are_counted_in_automatic_zones()
    {
        await Seed();
        await Workout(RouteAnalyzerTests.Fixture);
        await Backfill().Process(10, CancellationToken.None);

        Assert.Equal(1, await Recount().Process(10, CancellationToken.None));

        Assert.Equal("110-128-146-165", ActivityRouteRepository.All.Single().ZoneTimes!.Fingerprint);
        Assert.Equal(0, await Recount().Process(10, CancellationToken.None));
    }

    [Fact]
    public async Task With_the_cardio_module_off_nothing_is_recounted_and_the_counting_is_kept()
    {
        await Seed();
        await Workout(RouteAnalyzerTests.Fixture);
        await Backfill().Process(10, CancellationToken.None);
        _user.SetHeartRateZones(Zones190);
        await Recount().Process(10, CancellationToken.None);
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        _user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 180, null, null));

        Assert.Equal(0, await Recount().Process(10, CancellationToken.None));
        Assert.Equal("114-133-152-171", ActivityRouteRepository.All.Single().ZoneTimes!.Fingerprint);

        _user.UpdatePreferences(new PreferenceChanges { CardioModule = true });
        Assert.Equal(1, await Recount().Process(10, CancellationToken.None));
        Assert.Equal("108-126-144-162", ActivityRouteRepository.All.Single().ZoneTimes!.Fingerprint);
    }

    [Fact]
    public void The_recount_is_a_scheduled_job_that_comes_back_every_minute()
    {
        var job = Recount();
        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);

        Assert.Equal(RecalculateZoneTimes.JobName, job.Name);
        Assert.Equal(now + RecalculateZoneTimes.Interval, job.NextRunAfter(now));
    }

    // ── Reading ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task An_activity_shows_its_zones_and_counts_on_the_spot_before_the_recount_reached_it()
    {
        await Seed();
        var workout = await Workout(RouteAnalyzerTests.Fixture);
        await Backfill().Process(10, CancellationToken.None);
        var read = new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, Now);

        var automatic = await read.Execute(new GetRouteStreamsInput(Id(workout)));
        Assert.Equal(HeartRateZoneMethod.Automatic, automatic.Zones!.Method);
        Assert.Equal(automatic.Stats.MovingSeconds!.Value, automatic.ZoneSeconds!.Sum(), 1);

        _user.SetHeartRateZones(Zones190);
        var counted = await read.Execute(new GetRouteStreamsInput(Id(workout)));

        Assert.Equal([114, 133, 152, 171], counted.Zones!.UpperBounds);
        Assert.Equal(counted.Stats.MovingSeconds!.Value, counted.ZoneSeconds!.Sum(), 1);
        Assert.Null(ActivityRouteRepository.All.Single().ZoneTimes); // a read never writes

        await Recount().Process(10, CancellationToken.None);
        Assert.Equal(counted.ZoneSeconds, (await read.Execute(new GetRouteStreamsInput(Id(workout)))).ZoneSeconds);
    }
}
