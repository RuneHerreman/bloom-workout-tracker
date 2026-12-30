using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using TestFixtures;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Routes;

/// <summary>A FIT file on a log that is there already, or on a new one (#398).</summary>
public sealed class TrackFileTests : ApplicationTestBase
{
    private readonly User _user = User.Create("rider@example.com", "rider", "hash", "Ri", "Der", 70m, 180, 4, new DateOnly(1990, 1, 1));
    private readonly Exercise _ride = Exercise.Create("Road Cycling", "Out.", ExerciseType.Cardio, ["Legs"]);
    private readonly Exercise _squat = Exercise.Create("Squat", "Down.", ExerciseType.Strength, ["Legs"]);

    private async Task Seed()
    {
        await UserRepository.Save(_user);
        await ExerciseRepository.Save(_ride);
        await ExerciseRepository.Save(_squat);
    }

    private async Task<Guid> Log(DateTime at, string? file = null, bool strength = false, TimeSpan? time = null, decimal? km = null)
    {
        var set = strength ? new LoggedSetInput("Strength", 0, null, null, null, 5, 100, "Kg", null) : new LoggedSetInput("Cardio", 0, time, km, "Km", null, null, null, null);
        var input = new CreateLoggedWorkoutInput(strength ? "Legs" : "Ride", [new LoggedExerciseInput((strength ? _squat : _ride).Id.Value, 0, [set], file)], LoggedAt: at);
        return (await new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<CreateLoggedWorkout>(), Routes).Execute(input)).LoggedWorkoutId;
    }

    private Task<ReadTrackFileOutput> Read(byte[] file, UserId? user = null) =>
        new ReadTrackFile(UnitOfWork, StubCurrentUser.With(user ?? _user.Id)).Execute(new ReadTrackFileInput(new MemoryStream(file)));

    private Task<AddTrackFileOutput> Add(Guid log, string file, UserId? user = null) =>
        new AddTrackFile(UnitOfWork, StubCurrentUser.With(user ?? _user.Id), Routes).Execute(new AddTrackFileInput(log, file));

    private async Task<LoggedWorkout> Saved(Guid id) => (await LoggedWorkoutRepository.ById(EntityId.New<LoggedWorkoutId>(id))).Value;

    [Fact]
    public async Task Reading_says_what_is_in_it_and_saves_nothing()
    {
        await Seed();

        var read = await Read(FitFile.Ride());

        Assert.Equal((FitFile.Start, 6000d, 1200d), (read.StartedAt, read.DistanceM, read.ElapsedSeconds));
        Assert.NotNull(read.Polyline);
        Assert.Empty(read.LoggedAs);
        Assert.Empty(LoggedWorkoutRepository.All);
        Assert.Empty(ActivityRouteRepository.All);
    }

    [Fact]
    public async Task An_activity_that_is_logged_already_gets_the_file_and_no_second_log()
    {
        await Seed();
        // As a watch's activity comes in: its real time is known, and it has no track.
        var id = await Log(FitFile.Start.AddMinutes(-1));
        var log = await Saved(id);
        log.AttachActivity(WorkoutActivity.Create("google-health", "1", FitFile.Start.AddMinutes(-1), 1260, 130, 200));
        await Log(FitFile.Start.AddMinutes(30), strength: true);

        var read = await Read(FitFile.Ride());
        var offer = Assert.Single(read.LoggedAs);
        Assert.Equal((id, true, false), (offer.WorkoutId, offer.CanAdd, offer.SameFile));

        Assert.True((await Add(id, read.File)).Added);
        Assert.Equal(2, LoggedWorkoutRepository.All.Count);
        var set = (await Saved(id)).LoggedExercises[0].Sets[0];
        Assert.Equal((6m, TimeSpan.FromMinutes(20)), (set.Distance!.Value, set.Duration!.Value));
        var route = Assert.Single(ActivityRouteRepository.All);
        Assert.Equal(RouteStatus.Processed, route.Status);
        Assert.Equal(200, route.Stats!.AvgPowerW);
    }

    [Fact]
    public async Task The_same_file_again_changes_nothing_even_on_a_log_of_another_day()
    {
        await Seed();
        var file = (await Read(FitFile.Ride())).File;
        var id = await Log(FitFile.Start.AddDays(3), file);
        var before = Assert.Single(ActivityRouteRepository.All).ProcessedAt;

        var again = Assert.Single((await Read(FitFile.Ride())).LoggedAs);
        Assert.Equal((id, false, true), (again.WorkoutId, again.CanAdd, again.SameFile));
        Assert.False((await Add(id, file)).Added);
        Assert.Equal(before, Assert.Single(ActivityRouteRepository.All).ProcessedAt);
    }

    [Fact]
    public async Task A_log_with_another_track_of_that_time_is_named_but_its_file_is_never_replaced()
    {
        await Seed();
        var id = await Log(FitFile.Start, TrackPayload.Store(FitFile.Ride(FitFile.Start.AddSeconds(5))));
        var read = await Read(FitFile.Ride());

        var log = Assert.Single(read.LoggedAs);
        Assert.Equal((false, false), (log.CanAdd, log.SameFile));
        await Assert.ThrowsAsync<TrackFileConflictException>(() => Add(id, read.File));
    }

    [Fact]
    public async Task What_was_typed_stays_when_a_file_is_added()
    {
        await Seed();
        _user.UpdatePreferences(new PreferenceChanges { TrackDistance = false });
        var id = await Log(FitFile.Start, time: TimeSpan.FromMinutes(25), km: 7);

        await Add(id, (await Read(FitFile.Ride())).File);

        var set = (await Saved(id)).LoggedExercises[0].Sets[0];
        Assert.Equal((7m, TimeSpan.FromMinutes(25)), (set.Distance!.Value, set.Duration!.Value));
    }

    [Fact]
    public async Task A_file_that_cant_be_read_is_refused_and_changes_no_log()
    {
        await Seed();
        var id = await Log(FitFile.Start);

        Assert.Equal("The file is damaged.", (await Assert.ThrowsAsync<RouteUnprocessableException>(() => Read(FitFile.Ride()[..^50]))).Message);
        await Assert.ThrowsAsync<RouteUnprocessableException>(() => Add(id, TrackPayload.Store(FitFile.Ride()[..^50])));
        Assert.Null((await Saved(id)).LoggedExercises[0].GpxData);
    }

    [Fact]
    public async Task Somebody_elses_log_is_not_found_nor_named()
    {
        await Seed();
        var id = await Log(FitFile.Start);
        var other = User.Create("other@example.com", "other", "hash", "Ot", "Her", 70m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(other);

        var read = await Read(FitFile.Ride(), other.Id);

        Assert.Empty(read.LoggedAs);
        await Assert.ThrowsAsync<LoggedWorkoutNotFoundException>(() => Add(id, read.File, other.Id));
    }

    [Fact]
    public async Task With_cardio_and_routes_off_no_file_is_read()
    {
        await Seed();
        var id = await Log(FitFile.Start);
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        await Assert.ThrowsAsync<CardioModuleOffException>(() => Read(FitFile.Ride()));
        await Assert.ThrowsAsync<CardioModuleOffException>(() => Add(id, TrackPayload.Store(FitFile.Ride())));
    }

    [Fact]
    public async Task An_activity_without_gps_is_left_out_of_the_routes_map_and_the_weather()
    {
        await Seed();
        var indoor = new FitFile().FileId().Session(2);
        for (var i = 0; i <= 60; i++) indoor.Record(i, distanceM: i * 8, hr: 140);
        var id = await Log(FitFile.Start, TrackPayload.Store(indoor.Build()));

        var streams = await new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, TimeProvider.System).Execute(new GetRouteStreamsInput(id));
        Assert.Null(streams.Polyline);
        Assert.Empty(streams.Lat);
        Assert.NotNull(streams.Hr);
        Assert.Empty((await new GetRoutePolylines(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetRoutePolylinesInput(null, new DateOnly(2026, 6, 1)))).Routes);
        Assert.Empty(await ActivityRouteRepository.NeedingWeather(_user.Id, DateTime.MaxValue, DateTime.MaxValue, 10));
    }
}
