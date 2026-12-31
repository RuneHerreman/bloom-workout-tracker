using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.ActivitySources.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.ActivitySources;

/// <summary>Everyday activity from a connected app (#392): the rules, accepting by hand, and the suggested rule.</summary>
public sealed class EverydayActivityTests : ActivitySourceTestBase
{
    private static readonly DateTime Morning = new(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc);
    private readonly FakeTrainingSetsQuery Sets = new();
    private StubCurrentUser Me => StubCurrentUser.With(User.Id);

    private async Task<ActivitySourceConnection> Connect(InboxMode mode, params EverydayRule[] rules)
    {
        var connection = await Connect();
        connection.SetInboxRules(mode, 0, []);
        connection.SetEverydayRules(rules);
        return connection;
    }

    private void Ride(string id, int minutes, int day = 0) =>
        Source.Has(Activity("Ride", "Road Cycling", id, Morning.AddDays(day)) with { ElapsedSeconds = minutes * 60, MovingSeconds = minutes * 60, Category = "cycling" });

    private Task CatchUp(ActivitySourceConnection connection) => Importer().CatchUp(Source, connection, UnitOfWork, CancellationToken.None);

    [Theory]
    [InlineData(InboxMode.Inbox)]
    [InlineData(InboxMode.Auto)]
    public async Task A_short_ride_becomes_everyday_and_a_longer_one_follows_the_other_rules(InboxMode mode)
    {
        var connection = await Connect(mode, EverydayRule.Create("cycling", 20));
        Ride("school", 20);
        Ride("tour", 21, day: 1);

        await CatchUp(connection);

        Assert.Equal(WorkoutKind.Everyday, (await ImportedWorkout("school"))!.Kind);
        var tour = await ImportedWorkout("tour");
        if (mode == InboxMode.Auto) Assert.Equal(WorkoutKind.Workout, tour!.Kind);
        else Assert.Equal("tour", InboxActivityRepository.All.Single().ActivityId);
    }

    [Fact]
    public async Task Without_rules_nothing_becomes_everyday()
    {
        var connection = await Connect(InboxMode.Auto);
        Ride("school", 10);

        await CatchUp(connection);

        Assert.Equal(WorkoutKind.Workout, (await ImportedWorkout("school"))!.Kind);
    }

    [Fact]
    public async Task A_pushed_activity_follows_the_rule_too()
    {
        await Connect(InboxMode.Inbox, EverydayRule.Create("cycling", 20));
        Ride("school", 12);

        await new HandleActivityEvent(UnitOfWork, Sources, Importer(), CreateLogger<HandleActivityEvent>())
            .Execute(new HandleActivityEventInput(Source.Name, AccountId, "school", ActivityChange.Created));

        Assert.Equal(WorkoutKind.Everyday, (await ImportedWorkout("school"))!.Kind);
    }

    [Theory]
    [InlineData(WorkoutKind.Workout)]
    [InlineData(WorkoutKind.Everyday)]
    public async Task A_ride_over_something_already_logged_waits_in_the_inbox(WorkoutKind logged)
    {
        var connection = await Connect(InboxMode.Auto, EverydayRule.Create("cycling", 20));
        await LoggedWorkoutRepository.Save(LoggedWorkout.Create(User.Id, "By hand", [], null, Morning.AddMinutes(15), kind: logged));
        Ride("school", 15);

        await CatchUp(connection);

        Assert.Null(await ImportedWorkout("school"));
        Assert.Equal(InboxStatus.Pending, InboxActivityRepository.All.Single().Status);
    }

    [Fact]
    public async Task With_the_module_off_no_rule_runs()
    {
        var connection = await Connect(InboxMode.Inbox, EverydayRule.Create("cycling", 20));
        User.UpdatePreferences(new PreferenceChanges { EverydayActivityModule = false });
        Ride("school", 12);
        await CatchUp(connection);
        Assert.Null(await ImportedWorkout("school"));
        Assert.Equal(InboxStatus.Pending, InboxActivityRepository.All.Single().Status);
    }

    [Fact]
    public async Task With_the_module_off_nothing_is_suggested()
    {
        User.UpdatePreferences(new PreferenceChanges { EverydayActivityModule = false });
        var connection = await Connect(InboxMode.Inbox);
        await AcceptEveryday(connection, 10, 11, 12);
        Assert.Null(await Suggestion());
        User.UpdatePreferences(new PreferenceChanges { EverydayActivityModule = true });
        Assert.NotNull(await Suggestion());
    }

    /// <summary>Rides that wait in the inbox and are each logged as everyday by hand.</summary>
    private async Task AcceptEveryday(ActivitySourceConnection connection, params int[] minutes)
    {
        for (var i = 0; i < minutes.Length; i++) Ride($"ride-{i}", minutes[i], day: i + 10);
        await CatchUp(connection);
        foreach (var item in InboxActivityRepository.All.Where(a => a.ActivityId.StartsWith("ride-", StringComparison.Ordinal) && a.Status == InboxStatus.Pending).ToList())
            await Accept(item, WorkoutKind.Everyday);
    }

    private Task Accept(InboxActivity item, WorkoutKind kind) =>
        new AcceptInboxActivity(UnitOfWork, Me, CreateActivityInbox()).Execute(new AcceptInboxActivityInput(item.Id.Value, kind));

    private async Task<EverydaySuggestionData?> Suggestion()
    {
        Sets.Everyday.Clear();
        Sets.Everyday.AddRange(LoggedWorkoutRepository.All.Where(w => w.Kind == WorkoutKind.Everyday).SelectMany(w => w.LoggedExercises.SelectMany(e =>
            e.Sets.Select(s => new TrainingSetData(w.Id.Value, w.LoggedAt, e.ExerciseId.Value, s.Type, null, null, null, null, null, s.Duration?.Value)))));
        return (await new GetEverydaySuggestion(UnitOfWork, Me, Sources, Sets).Execute(new GetEverydaySuggestionInput())).Suggestion;
    }

    private Task Answer(bool accept, string source = "test") =>
        new AnswerEverydaySuggestion(UnitOfWork, Me).Execute(new AnswerEverydaySuggestionInput(source, "cycling", 20, accept));

    [Fact]
    public async Task After_three_by_hand_the_longest_rounded_up_is_suggested()
    {
        var connection = await Connect(InboxMode.Inbox);
        await AcceptEveryday(connection, 12, 16);
        Assert.Null(await Suggestion());

        await AcceptEveryday(connection, 12, 16, 9);

        Assert.Equal(new EverydaySuggestionData("test", "cycling", 20, 3), await Suggestion());
    }

    [Fact]
    public async Task A_log_switched_back_to_a_workout_does_not_count()
    {
        await AcceptEveryday(await Connect(InboxMode.Inbox), 10, 11, 12);
        LoggedWorkoutRepository.All.First().ChangeKind(WorkoutKind.Workout);

        Assert.Null(await Suggestion());
    }

    [Fact]
    public async Task What_a_rule_logged_does_not_count_towards_a_suggestion()
    {
        var connection = await Connect(InboxMode.Auto, EverydayRule.Create("cycling", 20));
        for (var i = 0; i < 3; i++) Ride($"school-{i}", 12, day: i);
        await CatchUp(connection);

        Assert.Equal(3, LoggedWorkoutRepository.All.Count(w => w.Kind == WorkoutKind.Everyday));
        Assert.Null(await Suggestion());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Either_answer_ends_the_question(bool accept)
    {
        var connection = await Connect(InboxMode.Inbox);
        await AcceptEveryday(connection, 10, 11, 12);

        await Answer(accept);

        Assert.Null(await Suggestion());
        Assert.Equal(accept ? [EverydayRule.Create("cycling", 20)] : [], connection.EverydayRules);
    }

    [Fact]
    public async Task Answering_for_an_app_that_is_not_connected_is_refused()
    {
        await Connect(InboxMode.Inbox);
        await Assert.ThrowsAsync<ActivitySourceNotConnectedException>(() => Answer(true, "elsewhere"));
    }

    [Fact]
    public async Task Rules_left_out_stay_and_an_empty_list_clears_them()
    {
        var connection = await Connect(InboxMode.Inbox);
        Task Set(params EverydayRuleData[]? rules) =>
            new SetSourceInboxRules(UnitOfWork, Me).Execute(new SetSourceInboxRulesInput("test", InboxMode.Inbox, 20, [], rules));

        await Set(new EverydayRuleData("cycling", 20));
        await Set(null);
        Assert.Equal([EverydayRule.Create("cycling", 20)], connection.EverydayRules);
        await Assert.ThrowsAsync<BloomGeneralException>(() => Set(new EverydayRuleData("skating", 20)));
        await Assert.ThrowsAsync<BloomGeneralException>(() => Set(new EverydayRuleData("cycling", 20), new EverydayRuleData("cycling", 30)));
        await Set([]);
        Assert.Empty(connection.EverydayRules);
    }

    [Fact]
    public async Task A_rides_heart_rate_is_kept_for_its_load_even_without_a_track()
    {
        var connection = await Connect(InboxMode.Inbox, EverydayRule.Create("cycling", 20));
        Source.Has(Activity("Ride", "Road Cycling", "school", Morning) with
        {
            ElapsedSeconds = 900,
            MovingSeconds = 900,
            Category = "cycling",
            AvgHeartRate = 121,
        });

        await CatchUp(connection);

        Assert.Equal((121, 900), (await ImportedWorkout("school"))!.Activity is { } a ? (a.AvgHeartRate, a.ElapsedSeconds) : default);
    }

    [Fact]
    public async Task Rides_logged_on_their_own_and_switched_by_hand_count_too_each_once()
    {
        var connection = await Connect(InboxMode.Inbox);
        await AcceptEveryday(connection, 12);
        connection.SetInboxRules(InboxMode.Auto, 0, []);
        Ride("auto-1", 17, day: 20);
        Ride("auto-2", 9, day: 21);
        await CatchUp(connection);
        Assert.Null(await Suggestion());

        foreach (var log in LoggedWorkoutRepository.All) log.ChangeKind(WorkoutKind.Everyday);
        Assert.Equal(new EverydaySuggestionData("test", "cycling", 20, 3), await Suggestion());

        (await ImportedWorkout("auto-1"))!.ChangeKind(WorkoutKind.Workout);
        Assert.Null(await Suggestion());
    }

    [Fact]
    public async Task A_log_whose_category_cannot_be_told_is_not_guessed()
    {
        await ExerciseRepository.Save(Bloom.Domain.Exercises.Exercise.Create("Snowshoeing", "On snow.", Bloom.Domain.Exercises.Enums.ExerciseType.Cardio, ["Legs"]));
        var connection = await Connect(InboxMode.Auto);
        for (var i = 0; i < 3; i++) Source.Has(Activity("Snow", "Snowshoeing", $"snow-{i}", Morning.AddDays(i)) with { Category = "walking" });
        await CatchUp(connection);
        foreach (var log in LoggedWorkoutRepository.All) log.ChangeKind(WorkoutKind.Everyday);

        Assert.Equal(3, LoggedWorkoutRepository.All.Count);
        Assert.Null(await Suggestion());
    }

    [Fact]
    public async Task An_activity_without_a_duration_waits_in_the_inbox()
    {
        var connection = await Connect(InboxMode.Inbox, EverydayRule.Create("cycling", 20));
        Ride("empty", 0);

        await CatchUp(connection);

        Assert.Empty(LoggedWorkoutRepository.All);
        Assert.Equal("empty", InboxActivityRepository.All.Single().ActivityId);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Of_two_overlapping_activities_in_one_import_the_second_waits(bool everydayRule)
    {
        var connection = await Connect(InboxMode.Auto);
        if (everydayRule) connection.SetEverydayRules([EverydayRule.Create("cycling", 20)]);
        else connection.ReviewOverlaps(true);
        Ride("watch", 15);
        Source.Has(Activity("Ride", "Road Cycling", "phone", Morning.AddMinutes(5)) with { ElapsedSeconds = 900, MovingSeconds = 900, Category = "cycling" });
        Source.Has(Activity("Ride", "Road Cycling", "later", Morning.AddHours(2)) with { ElapsedSeconds = 900, MovingSeconds = 900, Category = "cycling" });

        await CatchUp(connection);

        Assert.NotNull(await ImportedWorkout("watch"));
        Assert.NotNull(await ImportedWorkout("later"));
        Assert.Equal("phone", InboxActivityRepository.All.Single().ActivityId);
    }

    [Theory]
    [InlineData(121, null)]
    [InlineData(null, 80)]
    [InlineData(121, 80)]
    public async Task What_was_measured_is_kept_the_same_logged_automatically_pushed_or_accepted(int? heartRate, int? kcal)
    {
        var connection = await Connect(InboxMode.Auto);
        SourceActivity Measured(string id, int day) => Activity("Ride", "Road Cycling", id, Morning.AddDays(day)) with
        {
            ElapsedSeconds = 900,
            MovingSeconds = 880,
            Category = "cycling",
            AvgHeartRate = heartRate,
            Kcal = kcal,
        };
        Source.Has(Measured("auto", 0));
        await CatchUp(connection);
        Source.Has(Measured("pushed", 1));
        await Push("pushed", ActivityChange.Created);
        connection.SetInboxRules(InboxMode.Inbox, 0, []);
        Source.Has(Measured("asked", 2));
        await CatchUp(connection);
        await Accept(InboxActivityRepository.All.Single(), WorkoutKind.Workout);

        var asked = (await ImportedWorkout("asked"))!;
        Assert.Equal((heartRate, kcal, 900), (asked.Activity!.AvgHeartRate, asked.Activity.Kcal, asked.Activity.ElapsedSeconds));
        foreach (var id in new[] { "auto", "pushed" })
        {
            // Load and calories are worked out from the recording and the sets: the same in, the same out.
            var log = (await ImportedWorkout(id))!;
            Assert.Equal(asked.Activity, log.Activity! with { ActivityId = "asked", StartedAtUtc = asked.Activity.StartedAtUtc });
            Assert.Equal(asked.LoggedExercises.Single().Sets.Single().Duration, log.LoggedExercises.Single().Sets.Single().Duration);
            // The recording says it; the note doesn't repeat it.
            Assert.Null(log.Note);
            Assert.Null(asked.Note);
        }
    }

    private Task<HandleActivityEventOutput> Push(string id, ActivityChange change) =>
        new HandleActivityEvent(UnitOfWork, Sources, Importer(), CreateLogger<HandleActivityEvent>())
            .Execute(new HandleActivityEventInput(Source.Name, AccountId, id, change));

    [Fact]
    public async Task An_everyday_ride_is_logged_once_follows_edits_and_goes_when_deleted_at_the_source()
    {
        var connection = await Connect(InboxMode.Inbox, EverydayRule.Create("cycling", 20));
        Ride("school", 12);
        await CatchUp(connection);
        await Push("school", ActivityChange.Created);
        await Importer().Import(Source, "access", null, User.Id, UnitOfWork, CancellationToken.None, connection);
        Assert.Equal(WorkoutKind.Everyday, Assert.Single(LoggedWorkoutRepository.All).Kind);

        // Longer than the rule now: it was decided once and stays what it is.
        Source.Has(Activity("To school", "Road Cycling", "school", Morning) with { ElapsedSeconds = 1800, MovingSeconds = 1800, Category = "cycling" });
        await Push("school", ActivityChange.Updated);
        var log = Assert.Single(LoggedWorkoutRepository.All);
        Assert.Equal((WorkoutKind.Everyday, "To school", 1800), (log.Kind, log.Name, log.Activity!.ElapsedSeconds));

        Source.Lost("school");
        await Push("school", ActivityChange.Deleted);
        Assert.Empty(LoggedWorkoutRepository.All);
        Assert.Empty(InboxActivityRepository.All);
    }

    [Theory]
    [InlineData(WorkoutKind.Workout)]
    [InlineData(WorkoutKind.Everyday)]
    public async Task An_edit_at_the_source_without_measurements_keeps_the_ones_there_are(WorkoutKind kind)
    {
        await Connect(InboxMode.Auto);
        var ride = Activity("Ride", "Road Cycling", "ride", Morning) with { Category = "cycling", AvgHeartRate = 121, Kcal = 80 };
        Source.Has(ride);
        await Push("ride", ActivityChange.Created);
        (await ImportedWorkout("ride"))!.ChangeKind(kind);

        Source.Has(ride with { AvgHeartRate = null, Kcal = null });
        await Push("ride", ActivityChange.Updated);
        Assert.Equal((121, 80), Figures());

        // And with a track, which used to replace the whole recording.
        Source.Has(ride with { AvgHeartRate = null, Kcal = null, HasTrack = true });
        Source.Track = [new(Morning, 50, 4), new(Morning.AddMinutes(1), 50.001, 4.001)];
        await Push("ride", ActivityChange.Updated);
        Assert.Equal((121, 80), Figures());

        Source.Track = [];
        Source.Has(ride with { AvgHeartRate = 130, Kcal = 95 });
        await Push("ride", ActivityChange.Updated);
        Assert.Equal((130, 95), Figures());

        (int?, int?) Figures() => LoggedWorkoutRepository.All.Single().Activity is { } a ? (a.AvgHeartRate, a.Kcal) : default;
    }
}
