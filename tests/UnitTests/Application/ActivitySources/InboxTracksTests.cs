using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.ActivitySources;

/// <summary>An activity with a GPS track brings its route along when it leaves the inbox, or later when the source didn't answer.</summary>
public sealed class InboxTracksTests : ApplicationTestBase
{
    private static readonly DateTime Start = new(2026, 12, 1, 7, 0, 0, DateTimeKind.Utc);
    private readonly FakeActivitySource _source = new("strava")
    {
        Track = [.. Enumerable.Range(0, 20).Select(i => new ActivityTrackPoint(Start.AddSeconds(i * 30), 51.05 + i * 0.001, 3.72, 10, 140))],
    };
    private readonly User _user = User.Create("a@example.com", "alice", "hash", "Alice", "Smith", 70m, 175, 3, new DateOnly(1990, 1, 1));
    private readonly Exercise _run = Exercise.Create("Outdoor Run", "A run outside.", ExerciseType.Cardio, ["Legs"]);

    public InboxTracksTests()
    {
        UserRepository.Save(_user).GetAwaiter().GetResult();
        ExerciseRepository.Save(_run).GetAwaiter().GetResult();
        ActivitySourceConnectionRepository.Save(ActivitySourceConnection.Create(_user.Id, "strava", "42", "access", "refresh", DateTime.UtcNow.AddHours(1), "Athlete"))
            .GetAwaiter().GetResult();
    }

    private async Task<InboxActivity> Waiting(bool hasTrack = true)
    {
        var item = InboxActivity.Create(_user.Id, "strava", "run-1", "Lunch Run", "Outdoor Run", "running", Start, 600, 590, 2100, 145, 200, hasTrack);
        await InboxActivityRepository.Save(item);
        return item;
    }

    private async Task<LoggedWorkout> Logged(int cardioExercises = 1, string? gpx = null)
    {
        var workout = LoggedWorkout.Create(_user.Id, "My run", [.. Enumerable.Range(0, cardioExercises).Select(Cardio)], null, Start);
        await LoggedWorkoutRepository.Save(workout);
        return workout;

        LoggedExercise Cardio(int order) => new LoggedExerciseInput(_run.Id.Value, order,
            [new LoggedSetInput("Cardio", 0, TimeSpan.FromMinutes(10), 2m, "Km", null, null, null, null)], gpx).ToLoggedExercise();
    }

    private async Task<LoggedWorkout> Accept(InboxActivity item)
    {
        var output = await new AcceptInboxActivity(UnitOfWork, StubCurrentUser.With(_user.Id), CreateActivityInbox(_source)).Execute(new AcceptInboxActivityInput(item.Id.Value));
        return (await LoggedWorkoutRepository.ById(new LoggedWorkoutId(output.LoggedWorkoutId))).Value;
    }

    private Task Merge(InboxActivity item, LoggedWorkout into) =>
        new MergeInboxActivity(UnitOfWork, StubCurrentUser.With(_user.Id), CreateInboxTracks(_source)).Execute(new MergeInboxActivityInput(item.Id.Value, into.Id.Value));

    private Task<int> RunJob() => new AttachInboxTracks(UnitOfWork, CreateInboxTracks(_source), CreateLogger<AttachInboxTracks>()).Process(CancellationToken.None);

    private void SourceIsDown() => _source.BeforeTrack = () => throw new HttpRequestException("down");

    [Fact]
    public async Task Accepting_puts_the_route_on_the_exercise()
    {
        var item = await Waiting();

        var workout = await Accept(item);

        Assert.NotNull(workout.LoggedExercises.Single().GpxData);
        Assert.True((await ActivityRouteRepository.ByWorkout(workout.Id)).HasValue);
        Assert.False(item.TrackPending);
    }

    [Fact]
    public async Task A_source_that_does_not_answer_never_stops_the_logging_and_the_job_brings_the_route_later_once()
    {
        var item = await Waiting();
        SourceIsDown();

        var workout = await Accept(item);

        Assert.Null(workout.LoggedExercises.Single().GpxData);
        Assert.True(item.TrackPending);
        Assert.Equal(0, await RunJob());
        Assert.True(item.TrackPending);

        _source.BeforeTrack = null;
        Assert.Equal(1, await RunJob());
        Assert.NotNull(workout.LoggedExercises.Single().GpxData);
        Assert.Equal(0, await RunJob());
    }

    [Fact]
    public async Task An_activity_without_a_track_asks_the_source_for_nothing()
    {
        var item = await Waiting(hasTrack: false);
        SourceIsDown();

        await Accept(item);

        Assert.False(item.TrackPending);
    }

    [Fact]
    public async Task Linking_puts_the_route_on_the_one_cardio_exercise()
    {
        var item = await Waiting();
        var mine = await Logged();

        await Merge(item, mine);

        Assert.NotNull(mine.LoggedExercises.Single().GpxData);
        Assert.Equal("strava", mine.Activity?.Source);
        Assert.False(item.TrackPending);
    }

    [Fact]
    public async Task Linking_never_replaces_your_own_file_and_does_not_guess_between_exercises()
    {
        var withFile = await Logged(gpx: "mine");
        await Merge(await Waiting(), withFile);
        Assert.Equal("mine", withFile.LoggedExercises.Single().GpxData);

        var second = InboxActivity.Create(_user.Id, "strava", "run-2", "Run", "Outdoor Run", "running", Start, 600, 590, 2100, null, null, true);
        await InboxActivityRepository.Save(second);
        var two = await Logged(cardioExercises: 2);
        await Merge(second, two);
        Assert.All(two.LoggedExercises, e => Assert.Null(e.GpxData));
        Assert.False(second.TrackPending);
    }

    [Fact]
    public async Task With_cardio_off_nothing_is_fetched_until_it_is_on_again()
    {
        var item = await Waiting();
        SourceIsDown();
        var workout = await Accept(item);
        _source.BeforeTrack = null;

        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        Assert.Equal(0, await RunJob());
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = true });
        Assert.Equal(1, await RunJob());
        Assert.NotNull(workout.LoggedExercises.Single().GpxData);
    }

    [Fact]
    public async Task A_workout_deleted_since_is_not_asked_for_again()
    {
        var item = await Waiting();
        SourceIsDown();
        await LoggedWorkoutRepository.Remove(await Accept(item));

        Assert.Equal(0, await RunJob());

        Assert.False(item.TrackPending);
    }
}
