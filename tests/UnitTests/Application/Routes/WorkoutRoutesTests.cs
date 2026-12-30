using System.IO.Compression;
using System.Text;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Routes;

/// <summary>Saving, backfilling and reading routes (#47) against the in-memory test doubles.</summary>
public sealed class WorkoutRoutesTests : ApplicationTestBase
{
    private readonly User _user = User.Create("runner@example.com", "runner", "hash", "Ru", "Nner", 70m, 180, 4, new DateOnly(1990, 1, 1));
    private Exercise _run = null!;

    private async Task<WorkoutRoutesTests> Seed()
    {
        await UserRepository.Save(_user);
        _run = Exercise.Create("Outdoor Run", "Out and about.", ExerciseType.Cardio, ["Legs"]);
        await ExerciseRepository.Save(_run);
        return this;
    }

    private static string GzipBase64(string xml)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true)) gz.Write(Encoding.UTF8.GetBytes(xml));
        return Convert.ToBase64String(ms.ToArray());
    }

    private static CreateLoggedWorkoutInput Run(Guid exerciseId, string? gpx, string name = "Morning run", DateTime? at = null) =>
        new(name, [new LoggedExerciseInput(exerciseId, 0, [new LoggedSetInput("Cardio", 0, TimeSpan.FromHours(1), 10m, "Km", null, null, null, null)], gpx)],
            LoggedAt: at ?? new DateTime(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc));

    private CreateLoggedWorkout Creator(User? user = null) =>
        new(UnitOfWork, StubCurrentUser.With((user ?? _user).Id), CreateLogger<CreateLoggedWorkout>(), Routes);

    private static LoggedWorkoutId Id(Guid id) => EntityId.New<LoggedWorkoutId>(id);

    private async Task<ActivityRoute> RouteOf(Guid workoutId) => (await ActivityRouteRepository.ByWorkout(Id(workoutId))).Value;

    // ── On save ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task Saving_a_workout_with_a_gpx_stores_its_derived_data_within_one_percent_of_the_browser_numbers()
    {
        await Seed();

        var created = await Creator().Execute(Run(_run.Id.Value, GzipBase64(RouteAnalyzerTests.Fixture)));

        var route = await RouteOf(created.LoggedWorkoutId);
        Assert.Equal(RouteStatus.Processed, route.Status);
        Assert.Equal("Outdoor Run", route.Sport);
        Assert.Equal(new DateTime(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc), route.StartedAt);
        var stats = route.Stats!;
        Assert.InRange(stats.DistanceM, 10446.1 * 0.99, 10446.1 * 1.01);
        Assert.InRange(stats.ElevationGainM!.Value, 42.64 * 0.99, 42.64 * 1.01);
        Assert.InRange(stats.ElapsedSeconds!.Value, 3596 * 0.99, 3596 * 1.01);
        Assert.InRange(stats.MovingSeconds!.Value, 3000, stats.ElapsedSeconds.Value);
        Assert.InRange(stats.AvgHr!.Value, 147.5 * 0.99, 147.5 * 1.01);
        Assert.Equal(178, stats.MaxHr);
        Assert.NotNull(route.Polyline);
        Assert.NotNull(route.Streams);
    }

    [Fact]
    public async Task Each_exercise_with_a_file_gets_its_own_route()
    {
        await Seed();
        var gpx = GzipBase64(RouteAnalyzerTests.Fixture);
        LoggedExerciseInput Walk(int order, string? file) =>
            new(_run.Id.Value, order, [new LoggedSetInput("Cardio", 0, TimeSpan.FromHours(1), 10m, "Km", null, null, null, null)], file);

        var created = await Creator().Execute(new CreateLoggedWorkoutInput("Three walks", [Walk(0, gpx), Walk(1, null), Walk(2, gpx)],
            LoggedAt: new DateTime(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc)));

        var routes = await ActivityRouteRepository.AllOfWorkout(Id(created.LoggedWorkoutId));
        Assert.Equal([0, 2], routes.Select(r => r.ExerciseOrder));
        Assert.All(routes, r => Assert.Equal(RouteStatus.Processed, r.Status));
        Assert.Equal(2, (await ActivityRouteRepository.ByWorkout(Id(created.LoggedWorkoutId), 2)).Value.ExerciseOrder);
    }

    [Fact]
    public async Task The_tracks_distance_replaces_the_typed_one_unless_switched_off()
    {
        await Seed();
        var gpx = GzipBase64(RouteAnalyzerTests.Fixture);

        var created = await Creator().Execute(Run(_run.Id.Value, gpx));
        var km = (await LoggedWorkoutRepository.ById(Id(created.LoggedWorkoutId))).Value.LoggedExercises[0].Sets[0].Distance!.Value;
        Assert.InRange(km, 10.4m, 10.5m);

        // Another user (the sync remembers settings per user for the length of a request).
        var keeper = User.Create("keeper@example.com", "keeper", "hash", "Kee", "Per", 70m, 180, 4, new DateOnly(1990, 1, 1));
        keeper.UpdatePreferences(new PreferenceChanges { TrackDistance = false });
        await UserRepository.Save(keeper);
        var typed = await Creator(keeper).Execute(Run(_run.Id.Value, gpx, at: new DateTime(2026, 5, 4, 7, 30, 0, DateTimeKind.Utc)));
        Assert.Equal(10m, (await LoggedWorkoutRepository.ById(Id(typed.LoggedWorkoutId))).Value.LoggedExercises[0].Sets[0].Distance!.Value);
    }

    [Fact]
    public async Task A_workout_without_a_gpx_gets_no_route()
    {
        await Seed();

        await Creator().Execute(Run(_run.Id.Value, null));

        Assert.Empty(ActivityRouteRepository.All);
    }

    [Theory]
    [InlineData("<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"")]
    [InlineData("%%% not a track %%%")]
    [InlineData("<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"></trkpt></trkseg></trk></gpx>")]
    public async Task A_corrupt_gpx_still_saves_the_workout_and_flags_the_route_unprocessable(string gpx)
    {
        await Seed();

        var created = await Creator().Execute(Run(_run.Id.Value, gpx));

        Assert.True((await LoggedWorkoutRepository.ById(Id(created.LoggedWorkoutId))).HasValue);
        var route = await RouteOf(created.LoggedWorkoutId);
        Assert.Equal(RouteStatus.Unprocessable, route.Status);
        Assert.False(string.IsNullOrWhiteSpace(route.FailureReason));
        Assert.Null(route.Stats);
        Assert.Null(route.Streams);
        Assert.Empty((await ActivityRouteRepository.Polylines(_user.Id, WorkoutKinds.Workout, DateTime.MinValue, DateTime.MaxValue, null)));
    }

    [Fact]
    public async Task Updating_a_workout_reprocesses_only_when_the_file_changed()
    {
        await Seed();
        var created = await Creator().Execute(Run(_run.Id.Value, RouteAnalyzerTests.Fixture));
        var before = await RouteOf(created.LoggedWorkoutId);
        var processedAt = before.ProcessedAt;
        var update = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<UpdateLoggedWorkout>(), Routes);
        var newDay = new DateTime(2026, 5, 4, 8, 0, 0, DateTimeKind.Utc);

        // Same file, new date: the route stays (same id, same processing) and follows the workout's date.
        await update.Execute(new UpdateLoggedWorkoutInput(created.LoggedWorkoutId, "Moved", newDay,
            Run(_run.Id.Value, RouteAnalyzerTests.Fixture).Exercises));
        var moved = await RouteOf(created.LoggedWorkoutId);
        Assert.Equal(before.Id, moved.Id);
        Assert.Equal(processedAt, moved.ProcessedAt);
        Assert.Equal(newDay, moved.StartedAt);

        // A different file: rebuilt in place.
        const string shortTrack = "<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"/><trkpt lat=\"50.01\" lon=\"4\"/></trkseg></trk></gpx>";
        await update.Execute(new UpdateLoggedWorkoutInput(created.LoggedWorkoutId, "Moved", newDay, Run(_run.Id.Value, shortTrack).Exercises));
        var rebuilt = await RouteOf(created.LoggedWorkoutId);
        Assert.Equal(before.Id, rebuilt.Id);
        Assert.InRange(rebuilt.Stats!.DistanceM, 1100, 1120);
        Assert.Single(ActivityRouteRepository.All);

        // The file removed: the derived data goes with it.
        await update.Execute(new UpdateLoggedWorkoutInput(created.LoggedWorkoutId, "Moved", newDay, Run(_run.Id.Value, null).Exercises));
        Assert.Empty(ActivityRouteRepository.All);
    }

    [Fact]
    public async Task With_the_cardio_module_off_nothing_is_processed_and_a_stale_route_is_dropped()
    {
        await Seed();
        var kept = await Creator().Execute(Run(_run.Id.Value, RouteAnalyzerTests.Fixture));
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        // A new workout while the module is off: saved, not processed.
        var offCreator = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<CreateLoggedWorkout>(),
            new WorkoutRouteSync(TimeProvider.System, CreateLogger<WorkoutRouteSync>()));
        var created = await offCreator.Execute(Run(_run.Id.Value, RouteAnalyzerTests.Fixture, "Second"));
        Assert.False((await ActivityRouteRepository.ByWorkout(Id(created.LoggedWorkoutId))).HasValue);
        Assert.True((await LoggedWorkoutRepository.ById(Id(created.LoggedWorkoutId))).HasValue);

        // Editing the first one while off drops its derived data (the file stays on the workout).
        var update = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<UpdateLoggedWorkout>(),
            new WorkoutRouteSync(TimeProvider.System, CreateLogger<WorkoutRouteSync>()));
        await update.Execute(new UpdateLoggedWorkoutInput(kept.LoggedWorkoutId, "Edited", new DateTime(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc),
            Run(_run.Id.Value, RouteAnalyzerTests.Fixture).Exercises));
        Assert.Empty(ActivityRouteRepository.All);
        Assert.NotNull((await LoggedWorkoutRepository.ById(Id(kept.LoggedWorkoutId))).Value.LoggedExercises[0].GpxData);
    }

    // ── Backfill ─────────────────────────────────────────────────────────────

    private async Task<LoggedWorkout> LegacyWorkout(User user, string? gpx, DateTime? at = null)
    {
        var workout = LoggedWorkout.Create(user.Id, "Old run",
            [LoggedExercise.Create(_run.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(30), 5m, Bloom.Domain.LoggedWorkouts.ValueObjects.DistanceUnit.Km)], gpx)],
            loggedAt: at ?? new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    private BackfillRoutes Job() => new(UnitOfWork, Routes, CreateLogger<BackfillRoutes>());

    [Fact]
    public async Task The_backfill_gives_every_workout_with_a_gpx_derived_data_and_can_be_run_again()
    {
        await Seed();
        var withGpx = new List<LoggedWorkout>();
        for (var i = 0; i < 25; i++) withGpx.Add(await LegacyWorkout(_user, i % 2 == 0 ? RouteAnalyzerTests.Fixture : GzipBase64(RouteAnalyzerTests.Fixture), new DateTime(2026, 1, 1).AddDays(i)));
        var corrupt = await LegacyWorkout(_user, "<gpx>broken", new DateTime(2026, 3, 1));
        await LegacyWorkout(_user, null, new DateTime(2026, 3, 2));
        var job = Job();

        var first = await job.Process(1000, CancellationToken.None);

        Assert.Equal(26, first);
        Assert.All(withGpx, w => Assert.Equal(RouteStatus.Processed, ActivityRouteRepository.ByWorkout(w.Id).Result.Value.Status));
        Assert.Equal(RouteStatus.Unprocessable, (await ActivityRouteRepository.ByWorkout(corrupt.Id)).Value.Status);
        Assert.Equal(26, ActivityRouteRepository.All.Count);

        var snapshot = ActivityRouteRepository.All.ToDictionary(r => r.Id, r => r.ProcessedAt);
        var second = await job.Process(1000, CancellationToken.None);

        Assert.Equal(0, second);
        Assert.Equal(26, ActivityRouteRepository.All.Count);
        Assert.All(ActivityRouteRepository.All, r => Assert.Equal(snapshot[r.Id], r.ProcessedAt));
    }

    [Fact]
    public async Task The_backfill_works_in_bounded_runs_and_catches_up_over_several()
    {
        await Seed();
        for (var i = 0; i < 15; i++) await LegacyWorkout(_user, RouteAnalyzerTests.Fixture, new DateTime(2026, 1, 1).AddDays(i));
        var job = Job();

        await job.Process(10, CancellationToken.None);
        Assert.Equal(10, ActivityRouteRepository.All.Count);
        await job.Process(10, CancellationToken.None);
        Assert.Equal(15, ActivityRouteRepository.All.Count);
    }

    [Fact]
    public async Task The_backfill_does_no_work_for_a_user_whose_cardio_module_is_off_until_it_is_switched_on()
    {
        await Seed();
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        await LegacyWorkout(_user, RouteAnalyzerTests.Fixture);
        var job = Job();

        Assert.Equal(0, await job.Process(100, CancellationToken.None));
        Assert.Empty(ActivityRouteRepository.All);

        _user.UpdatePreferences(new PreferenceChanges { CardioModule = true });
        // A fresh scope in real life (the job is scoped and remembers module settings per run).
        Assert.Equal(1, await new BackfillRoutes(UnitOfWork,
            new WorkoutRouteSync(TimeProvider.System, CreateLogger<WorkoutRouteSync>()), CreateLogger<BackfillRoutes>()).Process(100, CancellationToken.None));
        Assert.Single(ActivityRouteRepository.All);
    }

    [Fact]
    public async Task The_backfill_rebuilds_routes_made_by_an_older_processing_version()
    {
        await Seed();
        var workout = await LegacyWorkout(_user, RouteAnalyzerTests.Fixture);
        await Job().Process(10, CancellationToken.None);
        var route = await RouteOf(workout.Id.Value);

        // Pretend the processing was improved since: the stored route claims an older version.
        typeof(ActivityRoute).GetProperty(nameof(ActivityRoute.Version))!.SetValue(route, ActivityRoute.CurrentVersion - 1);

        Assert.Equal(1, await Job().Process(10, CancellationToken.None));
        Assert.Equal(ActivityRoute.CurrentVersion, (await RouteOf(workout.Id.Value)).Version);
    }

    [Fact]
    public void The_backfill_is_a_scheduled_job_that_comes_back_every_few_minutes()
    {
        var job = Job();
        var now = new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);

        Assert.Equal(BackfillRoutes.JobName, job.Name);
        Assert.Equal(now + BackfillRoutes.Interval, job.NextRunAfter(now));
    }

    // ── Reading ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task Streams_are_returned_to_the_owner_and_hidden_from_everybody_else()
    {
        await Seed();
        var created = await Creator().Execute(Run(_run.Id.Value, RouteAnalyzerTests.Fixture));

        var output = await new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(created.LoggedWorkoutId));

        Assert.Equal("Outdoor Run", output.Sport);
        Assert.Equal(output.Count, output.DistanceM.Length);
        Assert.Equal(output.Count, output.Hr!.Length);
        Assert.InRange(output.Stats.DistanceM, 10400, 10500);
        Assert.NotEmpty(output.Polyline!);

        await Assert.ThrowsAsync<RouteNotFoundException>(() =>
            new GetRouteStreams(UnitOfWork, StubCurrentUser.Random(), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(created.LoggedWorkoutId)));
        await Assert.ThrowsAsync<RouteNotFoundException>(() =>
            new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(Guid.NewGuid())));
    }

    [Fact]
    public async Task An_unprocessable_route_has_no_streams()
    {
        await Seed();
        var created = await Creator().Execute(Run(_run.Id.Value, "<gpx>broken"));

        var error = await Assert.ThrowsAsync<RouteUnprocessableException>(() =>
            new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(created.LoggedWorkoutId)));
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
    }

    [Fact]
    public async Task Opening_a_workout_the_backfill_has_not_reached_yet_processes_its_route_on_the_spot()
    {
        await Seed();
        var legacy = await LegacyWorkout(_user, RouteAnalyzerTests.Fixture, new DateTime(2026, 1, 1));
        Assert.Empty(ActivityRouteRepository.All);

        var output = await new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(legacy.Id.Value));

        Assert.InRange(output.Stats.DistanceM, 10400, 10500);
        Assert.Single(ActivityRouteRepository.All);
        Assert.Equal(0, await Job().Process(100, CancellationToken.None));
    }

    [Fact]
    public async Task Somebody_else_opening_a_workout_does_not_process_its_route()
    {
        await Seed();
        var legacy = await LegacyWorkout(_user, RouteAnalyzerTests.Fixture, new DateTime(2026, 1, 1));

        await Assert.ThrowsAsync<RouteNotFoundException>(() =>
            new GetRouteStreams(UnitOfWork, StubCurrentUser.Random(), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(legacy.Id.Value)));
        Assert.Empty(ActivityRouteRepository.All);
    }

    [Fact]
    public async Task Polylines_are_filtered_by_date_and_sport_and_leave_out_failed_routes()
    {
        await Seed();
        var ride = Exercise.Create("Road Cycling", "Wheels.", ExerciseType.Cardio, ["Legs"]);
        await ExerciseRepository.Save(ride);
        await Creator().Execute(Run(_run.Id.Value, RouteAnalyzerTests.Fixture, "May 1", new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc)));
        await Creator().Execute(Run(ride.Id.Value, RouteAnalyzerTests.Fixture, "May 10", new DateTime(2026, 5, 10, 23, 30, 0, DateTimeKind.Utc)));
        await Creator().Execute(Run(_run.Id.Value, "<gpx>broken", "Broken", new DateTime(2026, 5, 11, 7, 0, 0, DateTimeKind.Utc)));
        var useCase = new GetRoutePolylines(UnitOfWork, StubCurrentUser.With(_user.Id));

        var all = await useCase.Execute(new GetRoutePolylinesInput(new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 31)));
        var lateOnLastDay = await useCase.Execute(new GetRoutePolylinesInput(new DateOnly(2026, 5, 10), new DateOnly(2026, 5, 10)));
        var runsOnly = await useCase.Execute(new GetRoutePolylinesInput(new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 31), "outdoor run"));
        var someoneElse = await new GetRoutePolylines(UnitOfWork, StubCurrentUser.Random()).Execute(new GetRoutePolylinesInput(new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 31)));
        var everything = await useCase.Execute(new GetRoutePolylinesInput(null, new DateOnly(2026, 5, 31)));

        Assert.Equal(["Outdoor Run", "Road Cycling"], all.Routes.Select(r => r.Sport));
        Assert.Single(lateOnLastDay.Routes);
        Assert.Equal(["Outdoor Run"], runsOnly.Routes.Select(r => r.Sport));
        Assert.Empty(someoneElse.Routes);
        Assert.Equal(all.Routes.Select(r => r.WorkoutId), everything.Routes.Select(r => r.WorkoutId)); // no start = all history, no cap
        Assert.All(all.Routes, r => Assert.NotEmpty(r.Polyline));
    }

    [Fact]
    public async Task An_impossible_range_is_refused()
    {
        var useCase = new GetRoutePolylines(UnitOfWork, StubCurrentUser.Random());

        await Assert.ThrowsAsync<InvalidRouteQueryException>(() => useCase.Execute(new GetRoutePolylinesInput(new DateOnly(2026, 5, 2), new DateOnly(2026, 5, 1))));
        await Assert.ThrowsAsync<InvalidRouteQueryException>(() => useCase.Execute(new GetRoutePolylinesInput(new DateOnly(2000, 1, 1), new DateOnly(2026, 5, 1))));
    }
}
