using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Infrastructure.GoogleHealth;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.GoogleHealth;

/// <summary>Workouts Google Health reports go to the activity inbox; rules can log them at once (#187, #188, #189).</summary>
public sealed class GoogleExerciseInboxTests : ApplicationTestBase
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);
    private static readonly DateTime Start = new(Today.Year, Today.Month, Today.Day, 7, 0, 0, DateTimeKind.Utc);
    private readonly FakeGoogleHealth _google = new();
    private readonly User _user = User.Create("a@example.com", "alice", "hash", "Alice", "Smith", 70m, 175, 3, new DateOnly(1990, 1, 1));
    private ActivitySourceConnection _conn = null!;

    public GoogleExerciseInboxTests()
    {
        UserRepository.Save(_user).GetAwaiter().GetResult();
        ExerciseRepository.Save(Exercise.Create("Outdoor Run", "A run outside.", ExerciseType.Cardio, ["Legs"])).GetAwaiter().GetResult();
        ExerciseRepository.Save(Exercise.Create("Weight Training", "Lifting.", ExerciseType.Strength, ["Chest"])).GetAwaiter().GetResult();
        _conn = GoogleConnection(_user.Id, "hu-1", "access", "refresh", DateTime.UtcNow.AddHours(1));
        _conn.SetInboxRules(InboxMode.Inbox, 20, []);
        ActivitySourceConnectionRepository.Save(_conn).GetAwaiter().GetResult();
    }

    private static GoogleExerciseSession Run(string id = "run-1", int minutes = 35, DateTime? start = null) =>
        new(new SourceActivity(id, "Run", "Outdoor Run", start ?? Start, minutes * 60, minutes * 60, 6000), "running", 148, 380);

    private static GoogleExerciseSession Lift(string id = "lift-1", int minutes = 55, DateTime? start = null) =>
        new(new SourceActivity(id, "Weights", "Weight Training", start ?? Start.AddHours(10), minutes * 60, minutes * 60, 0), "strength", 112, 260);

    private Task<int> Import() => CreateActivityImporter().CatchUp(new GoogleHealthActivitySource(_google, _google), _conn, UnitOfWork, CancellationToken.None);

    private AcceptInboxActivity Accept() => new(UnitOfWork, StubCurrentUser.With(_user.Id), CreateActivityInbox());

    [Fact]
    public async Task By_default_sessions_wait_in_the_inbox_and_nothing_is_logged()
    {
        _google.Exercises.AddRange([Run(), Lift()]);

        Assert.Equal(2, await Import());

        Assert.Equal(2, await InboxActivityRepository.CountPending(_user.Id));
        Assert.Equal(0, await LoggedWorkoutRepository.CountBetween(_user.Id, WorkoutKinds.All, DateTime.MinValue, DateTime.MaxValue));
    }

    [Fact]
    public async Task Syncing_again_never_brings_back_a_session_that_was_decided_or_is_waiting()
    {
        _google.Exercises.AddRange([Run(), Lift()]);
        await Import();
        var first = InboxActivityRepository.All.First();
        await new DismissInboxActivity(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new DismissInboxActivityInput(first.Id.Value));

        Assert.Equal(0, await Import());

        Assert.Equal(1, await InboxActivityRepository.CountPending(_user.Id));
        Assert.Equal(2, InboxActivityRepository.All.Count);
    }

    [Fact]
    public async Task A_dismissed_activity_can_be_brought_back_once_and_a_logged_one_cannot()
    {
        _google.Exercises.AddRange([Run(), Lift()]);
        await Import();
        var first = InboxActivityRepository.All.First();
        var me = StubCurrentUser.With(_user.Id);
        await new DismissInboxActivity(UnitOfWork, me).Execute(new DismissInboxActivityInput(first.Id.Value));

        await new ReopenInboxActivity(UnitOfWork, me).Execute(new ReopenInboxActivityInput(first.Id.Value));

        Assert.Equal(2, await InboxActivityRepository.CountPending(_user.Id));
        await Assert.ThrowsAsync<InboxActivityConflictException>(() =>
            new ReopenInboxActivity(UnitOfWork, me).Execute(new ReopenInboxActivityInput(first.Id.Value)));
        await Accept().Execute(new AcceptInboxActivityInput(first.Id.Value));
        await Assert.ThrowsAsync<InboxActivityConflictException>(() =>
            new ReopenInboxActivity(UnitOfWork, me).Execute(new ReopenInboxActivityInput(first.Id.Value)));
    }

    [Fact]
    public async Task Accepting_logs_a_workout_with_the_watch_numbers_on_its_recording_and_never_twice()
    {
        _google.Exercises.Add(Run());
        await Import();
        var item = InboxActivityRepository.All.Single();

        var output = await Accept().Execute(new AcceptInboxActivityInput(item.Id.Value));

        var workout = (await LoggedWorkoutRepository.ByExternalId(_user.Id, "google-health:run-1")).Value;
        Assert.Equal(output.LoggedWorkoutId, workout.Id.Value);
        // The numbers live on the recording (the log's heart-rate row averages the samples), not in the note.
        Assert.Equal((148, 380), (workout.Activity!.AvgHeartRate, workout.Activity.Kcal));
        Assert.DoesNotContain("bpm", workout.Note ?? "");
        Assert.Equal(InboxStatus.Accepted, item.Status);
        await Assert.ThrowsAsync<InboxActivityConflictException>(() => Accept().Execute(new AcceptInboxActivityInput(item.Id.Value)));
        // An import that ran before the inbox existed must not offer it again either.
        Assert.Equal(0, await Import());
    }

    [Fact]
    public async Task Rules_log_long_enough_sessions_of_a_picked_kind_and_leave_the_rest_in_the_inbox()
    {
        _conn.SetInboxRules(InboxMode.Auto, 30, ["running"]);
        _google.Exercises.AddRange([Run("long-run", 45), Run("short-run", 12, Start.AddHours(3)), Lift()]);

        Assert.Equal(3, await Import());

        Assert.True((await LoggedWorkoutRepository.ByExternalId(_user.Id, "google-health:long-run")).HasValue);
        Assert.False((await LoggedWorkoutRepository.ByExternalId(_user.Id, "google-health:short-run")).HasValue);
        Assert.Equal(["lift-1", "short-run"], InboxActivityRepository.All.Where(a => a.Status == InboxStatus.Pending).Select(a => a.ActivityId).Order());
    }

    [Fact]
    public async Task A_session_overlapping_a_workout_you_logged_waits_even_when_a_rule_matches_and_can_be_merged_into_it()
    {
        _conn.SetInboxRules(InboxMode.Auto, 0, []);
        var mine = LoggedWorkout.Create(_user.Id, "Push day", [], null, Start.AddHours(10).AddMinutes(70), null, null);
        await LoggedWorkoutRepository.Save(mine);
        _google.Exercises.Add(Lift());

        await Import();

        var item = InboxActivityRepository.All.Single();
        Assert.Equal(InboxStatus.Pending, item.Status);
        var shown = (await new GetActivityInbox(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetActivityInboxInput())).Items.Single();
        Assert.Equal("Push day", Assert.Single(shown.Overlaps).Name);

        await new MergeInboxActivity(UnitOfWork, StubCurrentUser.With(_user.Id), CreateInboxTracks()).Execute(new MergeInboxActivityInput(item.Id.Value, mine.Id.Value));

        Assert.Equal(InboxStatus.Merged, item.Status);
        Assert.Equal(mine.Id.Value, item.LoggedWorkoutId);
        Assert.Equal(1, await LoggedWorkoutRepository.CountBetween(_user.Id, WorkoutKinds.All, DateTime.MinValue, DateTime.MaxValue));
        // The workout keeps the recording: when it ran and what the device measured.
        Assert.Equal("google-health", mine.Activity?.Source);
        Assert.Equal(item.StartedAt, mine.Activity!.StartedAtUtc);
        Assert.Equal(item.ElapsedSeconds, mine.Activity.ElapsedSeconds);
        Assert.Equal(item.AvgHeartRate, mine.Activity.AvgHeartRate);
    }

    [Fact]
    public async Task Off_means_no_request_and_a_turned_off_module_means_nothing_is_fetched_or_kept()
    {
        _google.Exercises.Add(Run());
        _conn.SetInboxRules(InboxMode.Off, 20, []);
        Assert.Equal(0, await Import());
        Assert.Empty(_google.ExerciseRanges);

        _conn.SetInboxRules(InboxMode.Inbox, 20, []);
        _user.UpdatePreferences(new PreferenceChanges { HealthDataModule = false });
        Assert.Equal(0, await Import());
        Assert.Empty(_google.ExerciseRanges);

        _user.UpdatePreferences(new PreferenceChanges { HealthDataModule = true, CardioModule = false });
        _google.Exercises.Add(Lift());
        Assert.Equal(1, await Import()); // cardio kinds are left out, a lifting session still comes
        Assert.Equal("lift-1", InboxActivityRepository.All.Single().ActivityId);
    }

    [Fact]
    public async Task Google_refusing_the_request_only_means_no_new_sessions()
    {
        _google.ExercisesFail = true;
        var result = await CreateGoogleHealthImportService(_google).Import(_conn, Today.AddDays(-3), Today, HealthData.Exercise, UnitOfWork, CancellationToken.None);
        Assert.Equal(0, result.Exercise);
        Assert.Empty(InboxActivityRepository.All);
    }

    [Fact]
    public async Task A_second_cursor_keeps_the_health_sync_and_the_workout_sync_apart()
    {
        _google.Exercises.Add(Run());
        await CreateGoogleHealthImportService(_google).Import(_conn, Today.AddDays(-3), Today, HealthData.Exercise, UnitOfWork, CancellationToken.None);

        Assert.NotNull(_conn.LastSyncedAt);
        Assert.Null(_conn.HealthSyncedAt);
        Assert.Equal(Start, _conn.SyncedThrough);
        // The next workout sync re-reads a few days before the newest workout, for sessions a watch uploads late.
        _google.ExerciseRanges.Clear();
        await Import();
        Assert.Equal(DateOnly.FromDateTime(Start).AddDays(-GoogleHealthActivitySource.OverlapDays), _google.ExerciseRanges.Single().From);
    }

    [Fact]
    public async Task Rules_are_validated_and_one_persons_inbox_is_not_anothers()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => _conn.SetInboxRules(InboxMode.Auto, 9999, []));
        Assert.Throws<ArgumentException>(() => _conn.SetInboxRules(InboxMode.Auto, 10, ["teleporting"]));

        _google.Exercises.Add(Run());
        await Import();
        var item = InboxActivityRepository.All.Single();
        var other = User.Create("b@example.com", "bob", "hash", "Bob", "Jones", 80m, 180, 3, new DateOnly(1991, 1, 1));
        await UserRepository.Save(other);
        await Assert.ThrowsAsync<InboxActivityNotFoundException>(() =>
            new DismissInboxActivity(UnitOfWork, StubCurrentUser.With(other.Id)).Execute(new DismissInboxActivityInput(item.Id.Value)));
    }

    [Fact]
    public async Task Deleting_the_data_on_disconnect_clears_the_inbox_but_keeps_logged_workouts()
    {
        _google.Exercises.AddRange([Run(), Lift()]);
        await Import();
        await Accept().Execute(new AcceptInboxActivityInput(InboxActivityRepository.All.First(a => a.ActivityId == "run-1").Id.Value));

        await new DisconnectHealthSource(UnitOfWork, StubCurrentUser.With(_user.Id), [_google], CreateLogger<DisconnectHealthSource>())
            .Execute(new DisconnectHealthSourceInput(FakeGoogleHealth.SourceKey, true));

        Assert.Empty(InboxActivityRepository.All);
        Assert.True((await LoggedWorkoutRepository.ByExternalId(_user.Id, "google-health:run-1")).HasValue);
    }
}
