using Bloom.Application.ActivitySources;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace UnitTests.Application.ActivitySources;

public sealed class HandleActivityEventTests : ActivitySourceTestBase
{
    private Task<HandleActivityEventOutput> Handle(ActivityChange change, string account = AccountId) =>
        new HandleActivityEvent(UnitOfWork, Sources, Importer(), CreateLogger<HandleActivityEvent>())
            .Execute(new HandleActivityEventInput(Source.Name, account, ActivityId, change));

    [Theory]
    [InlineData(InboxMode.Inbox, 0, "")]
    [InlineData(InboxMode.Auto, 60, "")]        // too short (31 minutes)
    [InlineData(InboxMode.Auto, 0, "cycling")]  // a kind the rules don't take
    public async Task A_new_activity_the_inbox_rules_hold_back_waits_there(InboxMode mode, int minMinutes, string categories)
    {
        (await Connect()).SetInboxRules(mode, minMinutes, categories.Split(',', StringSplitOptions.RemoveEmptyEntries));
        Source.Has(Activity() with { Category = "running" });

        await Handle(ActivityChange.Created);
        await Handle(ActivityChange.Updated);

        Assert.Null(await ImportedWorkout());
        Assert.Equal(InboxStatus.Pending, InboxActivityRepository.All.Single().Status);
    }

    [Fact]
    public async Task A_switched_off_source_brings_nothing_new_but_logged_workouts_still_follow_edits()
    {
        var connection = await Connect();
        Source.Has(Activity());
        await Handle(ActivityChange.Created);
        connection.SetInboxRules(InboxMode.Off, 0, []);

        Source.Has(Activity("Renamed run"));
        Source.Has(Activity(id: "9002"));
        await Handle(ActivityChange.Updated);
        var output = await new HandleActivityEvent(UnitOfWork, Sources, Importer(), CreateLogger<HandleActivityEvent>())
            .Execute(new HandleActivityEventInput(Source.Name, AccountId, "9002", ActivityChange.Created));

        Assert.Equal(ActivityEventOutcome.Ignored, output.Outcome);
        Assert.Equal(0, Source.FetchCount("9002"));
        Assert.Empty(InboxActivityRepository.All);
        Assert.Equal("Renamed run", (await ImportedWorkout())!.Name);
    }

    [Fact]
    public async Task Created_activity_is_imported_as_a_cardio_workout()
    {
        await Connect();
        Source.Has(Activity());

        var output = await Handle(ActivityChange.Created);

        Assert.Equal(ActivityEventOutcome.Imported, output.Outcome);
        var workout = await ImportedWorkout();
        Assert.NotNull(workout);
        Assert.Equal("Morning Run", workout.Name);
        Assert.Equal(User.Id, workout.UserId);
    }

    [Fact]
    public async Task Updated_activity_changes_name_and_exercise_without_duplicating_the_workout()
    {
        await Connect();
        Source.Has(Activity());
        await Handle(ActivityChange.Created);
        var runId = (await ImportedWorkout())!.LoggedExercises.Single().ExerciseId;

        Source.Has(Activity("Evening Ride", "Road Cycling"));
        var output = await Handle(ActivityChange.Updated);

        Assert.Equal(ActivityEventOutcome.Updated, output.Outcome);
        var workout = (await ImportedWorkout())!;
        Assert.Equal("Evening Ride", workout.Name);
        Assert.NotEqual(runId, workout.LoggedExercises.Single().ExerciseId);
        Assert.Single(await LoggedWorkoutRepository.GetExistingExternalIds(User.Id, [ActivityWorkoutMapper.ExternalId(Source.Name, ActivityId)]));
    }

    [Fact]
    public async Task Update_takes_the_sources_rating_but_keeps_one_made_in_bloom_when_the_source_has_none()
    {
        await Connect();
        Source.Has(Activity() with { PerceivedExertion = 6 });
        await Handle(ActivityChange.Created);
        Assert.Equal(6, (await ImportedWorkout())!.SessionRpe!.Value);

        var workout = (await ImportedWorkout())!;
        workout.RateSession(SessionRpe.Create(8));
        await LoggedWorkoutRepository.Save(workout);
        Source.Has(Activity("Renamed run"));
        await Handle(ActivityChange.Updated);

        Assert.Equal(8, (await ImportedWorkout())!.SessionRpe!.Value);
    }

    [Fact]
    public async Task A_deleted_activity_the_source_no_longer_has_deletes_the_workout()
    {
        await Connect();
        Source.Has(Activity());
        await Handle(ActivityChange.Created);
        Source.Lost(ActivityId);

        var output = await Handle(ActivityChange.Deleted);

        Assert.Equal(ActivityEventOutcome.Deleted, output.Outcome);
        Assert.Null(await ImportedWorkout());
    }

    [Fact]
    public async Task A_deletion_the_source_does_not_confirm_deletes_nothing()
    {
        await Connect();
        Source.Has(Activity());
        await Handle(ActivityChange.Created);

        var output = await Handle(ActivityChange.Deleted);

        Assert.Equal(ActivityEventOutcome.NothingToDo, output.Outcome);
        Assert.NotNull(await ImportedWorkout());
    }

    [Fact]
    public async Task Deleting_an_activity_that_was_never_imported_does_nothing()
    {
        await Connect();

        Assert.Equal(ActivityEventOutcome.NothingToDo, (await Handle(ActivityChange.Deleted)).Outcome);
    }

    [Fact]
    public async Task Event_for_an_unknown_account_is_ignored()
    {
        Source.Has(Activity());

        var output = await Handle(ActivityChange.Created, account: "12345");

        Assert.Equal(ActivityEventOutcome.Ignored, output.Outcome);
        Assert.Empty(Source.Fetches);
    }

    [Fact]
    public async Task Event_is_ignored_while_cardio_is_off()
    {
        await Connect();
        Source.Has(Activity());
        TurnCardioOff();

        var output = await Handle(ActivityChange.Created);

        Assert.Equal(ActivityEventOutcome.Ignored, output.Outcome);
        Assert.Null(await ImportedWorkout());
        Assert.Empty(Source.Fetches);
    }

    [Fact]
    public async Task Created_activity_the_source_no_longer_has_does_nothing()
    {
        await Connect();

        var output = await Handle(ActivityChange.Created);

        Assert.Equal(ActivityEventOutcome.NothingToDo, output.Outcome);
        Assert.Null(await ImportedWorkout());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Deauthorisation_removes_the_connection_only_when_the_source_refuses_us(bool revoked)
    {
        await Connect();
        Source.Revoked = revoked;
        var useCase = new HandleActivitySourceDeauthorization(UnitOfWork, Sources, Importer(), CreateLogger<HandleActivitySourceDeauthorization>());

        var output = await useCase.Execute(new HandleActivitySourceDeauthorizationInput(Source.Name, AccountId));

        Assert.Equal(revoked, output.Removed);
        Assert.Equal(!revoked, (await ActivitySourceConnectionRepository.ByExternalAccount(Source.Name, AccountId)).HasValue);
    }

    [Fact]
    public async Task Created_activity_waits_in_the_inbox_when_the_rules_say_so()
    {
        var connection = await Connect();
        connection.SetInboxRules(InboxMode.Inbox, 20, []);
        Source.Has(Activity());

        var output = await Handle(ActivityChange.Created);

        Assert.Equal(ActivityEventOutcome.Queued, output.Outcome);
        Assert.Null(await ImportedWorkout());
        Assert.Equal(1, await InboxActivityRepository.CountPending(User.Id));
    }

    [Fact]
    public async Task A_dismissed_activity_is_not_brought_back_by_an_update()
    {
        var connection = await Connect();
        connection.SetInboxRules(InboxMode.Inbox, 20, []);
        Source.Has(Activity());
        await Handle(ActivityChange.Created);
        var item = (await InboxActivityRepository.Pending(User.Id)).Single();
        item.Dismiss();
        await InboxActivityRepository.Save(item);

        var output = await Handle(ActivityChange.Updated);

        Assert.Equal(ActivityEventOutcome.NothingToDo, output.Outcome);
        Assert.Null(await ImportedWorkout());
        Assert.Equal(0, await InboxActivityRepository.CountPending(User.Id));
    }
}
