using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.ActivitySources;

/// <summary>An activity with a track (and its heart rate) keeps it however it reaches Bloom.</summary>
public sealed class RecordedTrackTests : ActivitySourceTestBase
{
    private static readonly DateTime Start = new(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc);

    public RecordedTrackTests() => Source.RecordsTracks = true;

    private void SourceHasRun(string id = ActivityId)
    {
        Source.Has(Activity(id: id) with { HasTrack = true });
        Source.Tracks[id] = [.. Enumerable.Range(0, 5).Select(i =>
            new ActivityTrackPoint(Start.AddSeconds(i * 450), 50 + i * 0.005, 4, HeartRate: 140 + i * 4))];
    }

    private async Task<LoggedWorkout> LoggedByHand(string name = "My run", DateTime? at = null)
    {
        var run = (await ExerciseRepository.ByName("Outdoor Run")).Value;
        var set = new LoggedSetInput("Cardio", 0, TimeSpan.FromMinutes(30), 5m, "Km", null, null, null, null);
        var workout = LoggedWorkout.Create(User.Id, name, [new LoggedExerciseInput(run.Id.Value, 0, [set], null).ToLoggedExercise()],
            loggedAt: at ?? Start.AddMinutes(40));
        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    private Task<int> CatchUp(ActivitySourceConnection connection) => Importer().CatchUp(Source, connection, UnitOfWork, default);

    private Task<HandleActivityEventOutput> Handle(ActivityChange change) =>
        new HandleActivityEvent(UnitOfWork, Sources, Importer(), CreateLogger<HandleActivityEvent>())
            .Execute(new HandleActivityEventInput(Source.Name, AccountId, ActivityId, change));

    private Task Backfill() => new BackfillActivityTracks(UnitOfWork, Sources, Importer(), CreateLogger<BackfillActivityTracks>()).Run(default);

    private int Workouts => LoggedWorkoutRepository.All.Count;

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_workout_you_logged_yourself_gets_the_file_and_recording_instead_of_a_second_one(bool webhook)
    {
        var connection = await Connect();
        var mine = await LoggedByHand();
        SourceHasRun();

        if (webhook) await Handle(ActivityChange.Created);
        else await CatchUp(connection);

        Assert.Equal(1, Workouts);
        Assert.NotNull(mine.LoggedExercises.Single().GpxData);
        Assert.Equal((Source.Name, 148), (mine.Activity!.Source, mine.Activity.AvgHeartRate));
        Assert.Equal(InboxStatus.Merged, InboxActivityRepository.All.Single().Status);
        Assert.Equal("My run", mine.Name);

        await Handle(ActivityChange.Updated); // a rename at the source never makes the second workout after all
        Assert.Equal(1, Workouts);
    }

    [Fact]
    public async Task Merging_by_hand_keeps_the_track_even_when_you_logged_it_under_another_exercise()
    {
        var connection = await Connect();
        connection.SetInboxRules(InboxMode.Inbox, 0, []);
        await ExerciseRepository.Save(Exercise.Create("Treadmill", "Indoors.", ExerciseType.Cardio, ["Legs"]));
        var set = new LoggedSetInput("Cardio", 0, TimeSpan.FromMinutes(30), 5m, "Km", null, null, null, null);
        var other = (await ExerciseRepository.ByName("Treadmill")).Value;
        var mine = LoggedWorkout.Create(User.Id, "My run", [new LoggedExerciseInput(other.Id.Value, 0, [set], null).ToLoggedExercise()], loggedAt: Start);
        await LoggedWorkoutRepository.Save(mine);
        SourceHasRun();
        await CatchUp(connection);

        await new MergeInboxActivity(UnitOfWork, StubCurrentUser.With(User.Id), CreateActivityInbox(), Importer(), Sources)
            .Execute(new MergeInboxActivityInput(InboxActivityRepository.All.Single().Id.Value, mine.Id.Value));

        Assert.NotNull(mine.LoggedExercises.Single().GpxData);
    }

    [Fact]
    public async Task With_two_candidates_it_waits_in_the_inbox()
    {
        await Connect();
        await LoggedByHand("Morning");
        await LoggedByHand("Also morning", Start.AddMinutes(90));
        SourceHasRun();

        await Handle(ActivityChange.Created);

        Assert.Equal(2, Workouts);
        Assert.Equal(InboxStatus.Pending, InboxActivityRepository.All.Single().Status);
        await Handle(ActivityChange.Updated);
        Assert.Equal(2, Workouts);
    }

    [Fact]
    public async Task Accepting_from_the_inbox_fetches_the_track()
    {
        var connection = await Connect();
        connection.SetInboxRules(InboxMode.Inbox, 0, []);
        SourceHasRun();
        await CatchUp(connection);
        var item = InboxActivityRepository.All.Single();

        await new AcceptInboxActivity(UnitOfWork, StubCurrentUser.With(User.Id), CreateActivityInbox(), Importer(), Sources)
            .Execute(new AcceptInboxActivityInput(item.Id.Value));

        var workout = (await ImportedWorkout())!;
        Assert.NotNull(workout.LoggedExercises.Single().GpxData);
        Assert.Equal(148, workout.Activity!.AvgHeartRate);
    }

    [Fact]
    public async Task A_track_that_could_not_be_fetched_is_fetched_later_and_only_once()
    {
        var connection = await Connect();
        SourceHasRun();
        Source.TracksFail = true;
        await CatchUp(connection);
        var workout = (await ImportedWorkout())!;
        Assert.Null(workout.LoggedExercises.Single().GpxData);

        await Backfill(); // still failing: stays on the list
        Source.TracksFail = false;
        await Backfill();

        Assert.NotNull(workout.LoggedExercises.Single().GpxData);
        var asked = Source.FetchCount(ActivityId);
        await Backfill();
        Assert.Equal(asked, Source.FetchCount(ActivityId));
    }

    [Fact]
    public async Task A_failing_request_never_takes_the_file_away()
    {
        await Connect();
        SourceHasRun();
        await Handle(ActivityChange.Created);

        Source.TracksFail = true;
        await Handle(ActivityChange.Updated);

        Assert.NotNull((await ImportedWorkout())!.LoggedExercises.Single().GpxData);
    }

    [Fact]
    public async Task The_workouts_heart_chart_shows_the_activitys_own_readings()
    {
        await Connect();
        SourceHasRun();
        await Handle(ActivityChange.Created);
        var workout = (await ImportedWorkout())!;

        var output = await new GetWorkoutHeartRate(UnitOfWork, StubCurrentUser.With(User.Id))
            .Execute(new GetWorkoutHeartRateInput(workout.Id.Value));

        Assert.Equal(156, output.MaxBpm);
        Assert.Equal(140, output.Points[0].Bpm);
    }
}
