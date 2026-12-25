using Bloom.Application.Exercises;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging.Abstractions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Routes;

/// <summary>Best efforts and PRs (#52): the sliding window maths, glitch filtering, the stored result, the job, the toggle and the reads.</summary>
public sealed class BestEffortTests : ApplicationTestBase
{
    // ── The maths ────────────────────────────────────────────────────────────

    /// <summary>A straight track sampled every <paramref name="step"/> metres; <paramref name="speed"/> says how fast each metre is covered.</summary>
    private static RouteStreams Track(double lengthM, Func<double, double> speed, double step = 5, Func<double, int?>? power = null,
        Func<int, double>? jump = null)
    {
        var n = (int)(lengthM / step) + 1;
        var dist = new double[n];
        var time = new double?[n];
        var lat = new double[n];
        var lon = new double[n];
        var pw = power is null ? null : new int?[n];
        var t = 0.0;
        for (var i = 0; i < n; i++)
        {
            if (i > 0)
            {
                var mid = (i - 0.5) * step;
                dist[i] = dist[i - 1] + step + (jump?.Invoke(i) ?? 0);
                t += step / speed(mid);
            }
            time[i] = Math.Round(t, 1);
            lat[i] = 50 + dist[i] / 111_000;
            lon[i] = 4;
            if (pw is not null) pw[i] = power!(t);
        }
        return RouteStreams.Create(dist, time, lat, lon, null, null, null, pw, null);
    }

    private static BestEffort? Effort(BestEfforts b, string key) => b.Efforts.SingleOrDefault(e => e.Key == key);

    [Fact]
    public void A_12_km_run_gets_1k_5k_and_10k_with_start_offsets()
    {
        // 3 m/s, except a fast kilometre (6 m/s) from 4 km to 5 km.
        var streams = Track(12_000, d => d is >= 4000 and < 5000 ? 6 : 3);

        var best = BestEffortCalculator.Calculate("Outdoor Run", streams);

        Assert.Equal(["400m", "1k", "1mi", "3k", "2mi", "5k", "10k"], best.Efforts.Select(e => e.Key));
        var k1 = Effort(best, "1k")!;
        Assert.Equal(166.7, k1.DurationS, 0.5);
        Assert.Equal(4000, k1.StartDistanceM, 10);
        Assert.Equal(1000, k1.DistanceM);
        // The fast km is inside the best 5 k, which takes 4 km at 3 m/s and the fast km: 1333.3 + 166.7 s.
        var k5 = Effort(best, "5k")!;
        Assert.Equal(1500, k5.DurationS, 1);
        Assert.InRange(k5.StartDistanceM, 0, 4000 + 10);
        Assert.True(k5.StartDistanceM + 5000 >= 5000 - 10, "the window holds the fast kilometre");
        Assert.Equal(400 / 6.0, Effort(best, "400m")!.DurationS, 0.5);
        Assert.True(k1.StartIndex <= k1.EndIndex);
        Assert.Equal(4000 / 3.0, k1.StartTimeS, 1);
    }

    [Fact]
    public void Only_distances_the_activity_covers_are_calculated()
    {
        var best = BestEffortCalculator.Calculate("Outdoor Run", Track(4_200, _ => 3));

        Assert.Equal(["400m", "1k", "1mi", "3k", "2mi"], best.Efforts.Select(e => e.Key));
        Assert.Null(Effort(best, "5k"));
    }

    [Fact]
    public void A_half_and_a_full_marathon_are_found_when_the_run_is_that_long()
    {
        var best = BestEffortCalculator.Calculate("Outdoor Run", Track(42_300, _ => 3, step: 40));

        Assert.NotNull(Effort(best, "half"));
        Assert.Equal(42195 / 3.0, Effort(best, "marathon")!.DurationS, 0);
        Assert.Equal(21097.5 / 3.0, Effort(best, "half")!.DurationS, 0);
    }

    [Fact]
    public void A_gps_spike_is_not_a_record()
    {
        // 3 m/s, with a "teleport" of 600 m inside one 1.7 s step at 6 km.
        var streams = Track(20_000, _ => 3, jump: i => i == 1200 ? 600 : 0);

        var best = BestEffortCalculator.Calculate("Outdoor Run", streams);

        // Without filtering, the 1 k that contains the jump would take 133 s. With it, no window contains the jump.
        Assert.True(Effort(best, "1k")!.DurationS >= 1000 / BestEffortCalculator.MaxRunSpeedMps);
        Assert.Equal(1000 / 3.0, Effort(best, "1k")!.DurationS, 1);
        Assert.Equal(400 / 3.0, Effort(best, "400m")!.DurationS, 1);
        // Every window that holds the spike is dropped: only 6 km lies before it, so the 10 k starts after it.
        var ten = Effort(best, "10k");
        Assert.NotNull(ten);
        Assert.True(ten.StartDistanceM >= 6000 + 600 - 5);
    }

    [Fact]
    public void Implausible_speeds_are_dropped_even_without_a_jump_in_distance()
    {
        // Time barely advances for 200 m: 100 m/s.
        var streams = Track(5_000, d => d is >= 2000 and < 2200 ? 100 : 3);

        var best = BestEffortCalculator.Calculate("Outdoor Run", streams);

        Assert.Equal(1000 / 3.0, Effort(best, "1k")!.DurationS, 1);
    }

    [Fact]
    public void A_pause_inside_a_window_counts_as_time()
    {
        // 3 m/s with a 10 minute stop at 1 km: the best 1 k must not use the stop.
        var streams = Track(3_000, d => d is >= 1000 and < 1005 ? 5 / 600.0 : 3);

        var best = BestEffortCalculator.Calculate("Outdoor Run", streams);

        Assert.InRange(Effort(best, "1k")!.DurationS, 330, 345);
    }

    [Fact]
    public void A_track_without_a_clock_or_another_sport_has_no_efforts()
    {
        var noClock = RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null);

        Assert.Empty(BestEffortCalculator.Calculate("Outdoor Run", noClock).Efforts);
        Assert.Empty(BestEffortCalculator.Calculate("Hiking Trail", Track(10_000, _ => 3)).Efforts);
        Assert.Empty(BestEffortCalculator.Calculate("Yoga", Track(10_000, _ => 3)).Efforts);
    }

    [Theory]
    [InlineData("Outdoor Run", EffortSport.Running)]
    [InlineData("Trail Run", EffortSport.Running)]
    [InlineData("Road Cycling", EffortSport.Cycling)]
    [InlineData("E-Bike Ride", EffortSport.Cycling)]
    [InlineData("Mountain Biking", EffortSport.Cycling)]
    [InlineData("Bench Press", EffortSport.None)]
    [InlineData("Rowing", EffortSport.None)]
    public void The_sport_comes_from_the_exercise_name(string name, EffortSport expected) =>
        Assert.Equal(expected, BestEffortCatalogue.SportOf(name));

    [Theory]
    [InlineData("Hardlopen", CardioDiscipline.Run, EffortSport.Running)]
    [InlineData("Zwift", CardioDiscipline.Ride, EffortSport.Cycling)]
    [InlineData("Running Machine Walk", CardioDiscipline.Walk, EffortSport.None)]
    public void What_the_exercise_says_it_is_goes_before_its_name(string name, CardioDiscipline discipline, EffortSport expected) =>
        Assert.Equal(expected, BestEffortCatalogue.SportOf(name, discipline));

    [Fact]
    public async Task Marking_your_own_exercise_as_a_run_finds_the_best_efforts_of_what_you_recorded_with_it()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var exercise = Exercise.CreateCustom(user.Id, "Duurloop", "Rustig", ExerciseType.Cardio, []);
        await ExerciseRepository.Save(exercise);
        var streams = Track(6_000, _ => 3);
        var route = ActivityRoute.CreateProcessed(user.Id, EntityId.New<LoggedWorkoutId>(), "Duurloop", DateTime.UtcNow, "hash", DateTime.UtcNow,
            RouteStats.Create(6_000, 2_000, 2_000, null, null, null, null, null, null), "poly", streams);
        route.SetBestEfforts(BestEffortCalculator.Calculate("Duurloop", streams));
        await ActivityRouteRepository.Save(route);

        await new UpdateCustomExercise(UnitOfWork, StubCurrentUser.With(user.Id), NullLogger<UpdateCustomExercise>.Instance)
            .Execute(new UpdateCustomExerciseInput(exercise.Id.Value, "Duurloop", "Rustig", "Cardio", [], Discipline: "Run"));
        Assert.Null(route.BestEfforts);
        await new RecalculateBestEfforts(UnitOfWork, NullLogger<RecalculateBestEfforts>.Instance).Process(10, CancellationToken.None);

        Assert.Equal("Running", route.BestEfforts!.Basis);
        Assert.NotNull(Effort(route.BestEfforts, "5k"));
    }

    [Fact]
    public void A_ride_with_a_power_meter_gets_its_best_5_20_and_60_minute_power()
    {
        // 8 m/s for 80 minutes; 200 W except a 25 minute block at 300 W starting at minute 30.
        var streams = Track(38_400, _ => 8, step: 20, power: t => t is >= 1800 and < 3300 ? 300 : 200);

        var best = BestEffortCalculator.Calculate("Road Cycling", streams);

        Assert.Equal(["power-5m", "power-20m", "power-60m"], best.Efforts.Select(e => e.Key));
        Assert.Equal(300, Effort(best, "power-5m")!.AvgPowerW);
        Assert.Equal(300, Effort(best, "power-20m")!.AvgPowerW);
        // 25 minutes at 300 W and 35 at 200 W.
        Assert.Equal((1500 * 300 + 2100 * 200) / 3600.0, Effort(best, "power-60m")!.AvgPowerW!.Value, 0);
        Assert.InRange(Effort(best, "power-20m")!.StartTimeS, 1800 - 10, 3300 - 1200 + 10);
        Assert.Equal(1200, Effort(best, "power-20m")!.DurationS);
        Assert.Equal(8, Effort(best, "power-20m")!.AvgSpeedMps, 1);
    }

    [Fact]
    public void A_ride_without_power_gets_speed_efforts_where_it_is_long_enough()
    {
        // 25 minutes at 6 m/s, then 10 minutes at 10 m/s: a 35 minute ride.
        var streams = Track(1500 * 6 + 600 * 10, d => d < 9000 ? 6 : 10, step: 20);

        var best = BestEffortCalculator.Calculate("Road Cycling", streams);

        Assert.Equal(["speed-5m", "speed-20m"], best.Efforts.Select(e => e.Key));
        Assert.Equal(10, Effort(best, "speed-5m")!.AvgSpeedMps, 1);
        Assert.Equal(3000, Effort(best, "speed-5m")!.DistanceM, 0);
    }

    [Fact]
    public void Power_dropouts_are_not_counted_as_zero_but_too_many_of_them_disqualify_a_window()
    {
        // The meter is silent between minute 10 and 14 of a 20 minute ride: no 20 minute window has 90 % coverage, and 5 minutes are fine.
        var streams = Track(9_600, _ => 8, step: 20, power: t => t is >= 600 and < 840 ? null : 250);

        var best = BestEffortCalculator.Calculate("Road Cycling", streams);

        Assert.Null(Effort(best, "power-20m"));
        Assert.Equal(250, Effort(best, "power-5m")!.AvgPowerW);
    }

    [Fact]
    public void Better_means_faster_for_distances_and_higher_for_power_and_speed()
    {
        BestEffort E(double duration, int? power, double speed) => BestEffort.Create("k", 0, 1, 0, 0, 100, duration, speed, power);

        Assert.True(BestEffortCatalogue.IsBetter(EffortKind.Distance, E(10, null, 1), E(11, null, 1)));
        Assert.False(BestEffortCatalogue.IsBetter(EffortKind.Distance, E(11, null, 1), E(11, null, 1)));
        Assert.True(BestEffortCatalogue.IsBetter(EffortKind.Power, E(300, 260, 1), E(300, 250, 1)));
        Assert.True(BestEffortCatalogue.IsBetter(EffortKind.Speed, E(300, null, 6), E(300, null, 5)));
    }

    // ── Saving, the job and the toggle ───────────────────────────────────────

    private readonly User _user = User.Create("runner@example.com", "runner", "hash", "Ru", "Nner", 70m, 180, 4, new DateOnly(1990, 1, 1));
    private Exercise _run = null!;
    private Exercise _ride = null!;

    private async Task Seed()
    {
        await UserRepository.Save(_user);
        _run = Exercise.Create("Outdoor Run", "Out and about.", ExerciseType.Cardio, ["Legs"]);
        _ride = Exercise.Create("Road Cycling", "On a bike.", ExerciseType.Cardio, ["Legs"]);
        await ExerciseRepository.Save(_run);
        await ExerciseRepository.Save(_ride);
    }

    private async Task<LoggedWorkout> Workout(DateTime at, Exercise? exercise = null)
    {
        var workout = LoggedWorkout.Create(_user.Id, "Run",
            [LoggedExercise.Create((exercise ?? _run).Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(30), 5m, Bloom.Domain.LoggedWorkouts.ValueObjects.DistanceUnit.Km)], RouteAnalyzerTests.Fixture)],
            loggedAt: at);
        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    private BackfillRoutes Backfill() => new(UnitOfWork, Routes, CreateLogger<BackfillRoutes>());
    private RecalculateBestEfforts Recalculate() => new(UnitOfWork, CreateLogger<RecalculateBestEfforts>());
    private async Task<ActivityRoute> RouteOf(LoggedWorkout w) => (await ActivityRouteRepository.ByWorkout(w.Id)).Value;

    [Fact]
    public async Task A_processed_run_stores_its_efforts_with_the_route()
    {
        await Seed();
        var workout = await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));

        await Backfill().Process(10, CancellationToken.None);

        var stored = (await RouteOf(workout)).BestEfforts!;
        Assert.Equal(BestEffortCalculator.Version, stored.Version);
        Assert.Equal(["400m", "1k", "1mi", "3k", "2mi", "5k", "10k"], stored.Efforts.Select(e => e.Key));
        // The fixture is 10.4 km in an hour with a pause: its pace is about 5:45/km, never faster than a sprint.
        Assert.InRange(Effort(stored, "1k")!.DurationS, 250, 450);
    }

    [Fact]
    public async Task The_job_calculates_routes_that_have_none_and_a_second_run_does_nothing()
    {
        await Seed();
        for (var i = 0; i < 12; i++) await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(i));
        await Backfill().Process(100, CancellationToken.None);
        foreach (var route in ActivityRouteRepository.All.Take(7)) route.SetBestEfforts(null);

        Assert.Equal(5, await Recalculate().Process(5, CancellationToken.None));
        Assert.Equal(2, await Recalculate().Process(100, CancellationToken.None));
        Assert.All(ActivityRouteRepository.All, r => Assert.NotNull(r.BestEfforts));
        Assert.Equal(0, await Recalculate().Process(100, CancellationToken.None));
    }

    [Fact]
    public async Task A_route_with_nothing_to_report_is_not_looked_at_again()
    {
        await Seed();
        var walk = Exercise.Create("Walking", "Slowly.", ExerciseType.Cardio, ["Legs"]);
        await ExerciseRepository.Save(walk);
        await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc), walk);
        await Backfill().Process(10, CancellationToken.None);
        ActivityRouteRepository.All.Single().SetBestEfforts(null);

        Assert.Equal(1, await Recalculate().Process(10, CancellationToken.None));
        Assert.Empty(ActivityRouteRepository.All.Single().BestEfforts!.Efforts);
        Assert.Equal(0, await Recalculate().Process(10, CancellationToken.None));
    }

    [Fact]
    public async Task An_older_algorithm_version_is_recalculated()
    {
        await Seed();
        await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await Backfill().Process(10, CancellationToken.None);
        var route = ActivityRouteRepository.All.Single();
        route.SetBestEfforts(BestEfforts.Create(BestEffortCalculator.Version, "Running", []));
        Assert.Equal(0, await Recalculate().Process(10, CancellationToken.None)); // current: nothing to do

        // The day the algorithm is bumped, the same route is picked up again.
        Assert.Single(await ActivityRouteRepository.NeedingBestEfforts(_user.Id, BestEffortCalculator.Version + 1, 10));
    }

    [Fact]
    public async Task With_the_cardio_module_off_nothing_is_calculated_and_what_exists_is_kept()
    {
        await Seed();
        await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await Backfill().Process(10, CancellationToken.None);
        var route = ActivityRouteRepository.All.Single();
        route.SetBestEfforts(null);
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        Assert.Equal(0, await Recalculate().Process(10, CancellationToken.None));
        Assert.Null(route.BestEfforts);

        _user.UpdatePreferences(new PreferenceChanges { CardioModule = true });
        Assert.Equal(1, await Recalculate().Process(10, CancellationToken.None));
        Assert.NotEmpty(route.BestEfforts!.Efforts);
    }

    [Fact]
    public async Task Switching_the_module_off_keeps_the_stored_efforts()
    {
        await Seed();
        await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await Backfill().Process(10, CancellationToken.None);
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        await Recalculate().Process(10, CancellationToken.None);
        await Backfill().Process(10, CancellationToken.None);

        Assert.NotEmpty(ActivityRouteRepository.All.Single().BestEfforts!.Efforts);
    }

    [Fact]
    public async Task Moving_a_workout_to_another_sport_looks_for_the_efforts_of_that_sport()
    {
        await Seed();
        var workout = await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await Backfill().Process(10, CancellationToken.None);
        Assert.Equal("Running", ActivityRouteRepository.All.Single().BestEfforts!.Basis);

        workout.Update("Ride", null, workout.LoggedAt,
            [LoggedExercise.Create(_ride.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(30), 5m, Bloom.Domain.LoggedWorkouts.ValueObjects.DistanceUnit.Km)], RouteAnalyzerTests.Fixture)]);
        await Routes.Sync(UnitOfWork, workout);

        Assert.Equal("Cycling", ActivityRouteRepository.All.Single().BestEfforts!.Basis);
    }

    // ── Reading and PR flags ─────────────────────────────────────────────────

    private static RouteBestEfforts Of(Guid id, int day, string key, double seconds) => new(id, 0, new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(day), "Outdoor Run",
        [BestEffort.Create(key, 0, 10, 0, 0, 5000, seconds, 5000 / seconds, null)]);

    [Fact]
    public void A_new_fastest_5k_is_a_PR_and_the_first_one_is_only_the_baseline()
    {
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();
        var c = Guid.NewGuid();
        var d = Guid.NewGuid();

        var flagged = BestEffortRecords.Flag([Of(d, 30, "5k", 1500), Of(b, 10, "5k", 1400), Of(a, 0, "5k", 1500), Of(c, 20, "5k", 1450)])["5k"];

        Assert.Equal([a, b, c, d], flagged.Select(e => e.WorkoutId));
        Assert.Equal([false, true, false, false], flagged.Select(e => e.Effort.IsPr));
        Assert.Equal([false, true, false, false], flagged.Select(e => e.Effort.IsRecord));
    }

    [Fact]
    public void A_tie_is_not_a_PR()
    {
        var flagged = BestEffortRecords.Flag([Of(Guid.NewGuid(), 0, "5k", 1500), Of(Guid.NewGuid(), 1, "5k", 1500)])["5k"];

        Assert.All(flagged, e => Assert.False(e.Effort.IsPr));
        Assert.Single(flagged, e => e.Effort.IsRecord);
    }

    [Fact]
    public async Task An_activity_lists_its_efforts_flagged_and_other_peoples_are_not_found()
    {
        await Seed();
        var first = await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        var second = await Workout(new DateTime(2026, 1, 8, 0, 0, 0, DateTimeKind.Utc));
        await Backfill().Process(10, CancellationToken.None);
        // The second run is faster over 5 k than the first.
        var slower = BestEffort.Create("5k", 0, 1, 0, 0, 5000, 2000, 2.5, null);
        var r1 = await RouteOf(first);
        r1.SetBestEfforts(BestEfforts.Create(1, "Running", [slower]));
        var fast = BestEffort.Create("5k", 0, 1, 0, 0, 5000, 1500, 3.33, null);
        (await RouteOf(second)).SetBestEfforts(BestEfforts.Create(1, "Running", [fast]));

        var read = new GetRouteBestEfforts(UnitOfWork, StubCurrentUser.With(_user.Id));
        var onFirst = (await read.Execute(new GetRouteBestEffortsInput(first.Id.Value))).Efforts.Single();
        var onSecond = (await read.Execute(new GetRouteBestEffortsInput(second.Id.Value))).Efforts.Single();

        Assert.False(onFirst.IsPr);
        Assert.False(onFirst.IsRecord);
        Assert.True(onSecond.IsPr);
        Assert.True(onSecond.IsRecord);
        Assert.Equal("5 km", onSecond.Label);
        Assert.Equal("Distance", onSecond.Kind);

        var stranger = new GetRouteBestEfforts(UnitOfWork, StubCurrentUser.With(EntityId.New<UserId>()));
        await Assert.ThrowsAsync<RouteNotFoundException>(() => stranger.Execute(new GetRouteBestEffortsInput(first.Id.Value)));
        await Assert.ThrowsAsync<RouteNotFoundException>(() => read.Execute(new GetRouteBestEffortsInput(Guid.NewGuid())));
    }

    [Fact]
    public async Task The_records_list_has_the_best_and_how_it_progressed()
    {
        await Seed();
        var ids = new List<LoggedWorkout>();
        for (var i = 0; i < 3; i++) ids.Add(await Workout(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(i * 7)));
        await Backfill().Process(10, CancellationToken.None);
        var seconds = new[] { 1500.0, 1600.0, 1400.0 };
        for (var i = 0; i < 3; i++)
            (await RouteOf(ids[i])).SetBestEfforts(BestEfforts.Create(1, "Running", [BestEffort.Create("5k", 0, 1, 0, 0, 5000, seconds[i], 5000 / seconds[i], null)]));

        var output = await new GetBestEfforts(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetBestEffortsInput());

        var record = Assert.Single(output.Records);
        Assert.Equal("5k", record.Key);
        Assert.Equal(3, record.Activities);
        Assert.Equal(ids[2].Id.Value, record.Best.WorkoutId);
        Assert.Equal(1400, record.Best.Effort.DurationS);
        Assert.Equal([ids[0].Id.Value, ids[2].Id.Value], record.Progression.Select(e => e.WorkoutId));
    }

    [Fact]
    public void The_recalculation_is_a_scheduled_job_that_comes_back_every_minute()
    {
        var job = Recalculate();
        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);

        Assert.Equal(RecalculateBestEfforts.JobName, job.Name);
        Assert.Equal(now + RecalculateBestEfforts.Interval, job.NextRunAfter(now));
    }
}
