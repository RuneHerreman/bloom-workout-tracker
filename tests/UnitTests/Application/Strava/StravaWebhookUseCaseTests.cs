using Bloom.Application.Contracts.Ports;
using Bloom.Application.Strava;
using Bloom.Domain.Shared;
using Bloom.Domain.Strava;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Strava;

public sealed class StravaWebhookUseCaseTests : ApplicationTestBase
{
    private const long SubscriptionId = 777;
    private const long AthleteId = 42;
    private const long ActivityId = 9001;

    private readonly FakeStravaClient _strava = new();
    private readonly FakeStravaWebhookState _state = new(SubscriptionId);
    private readonly UserId _userId = EntityId.New<UserId>();

    private async Task<StravaConnection> Connect(long athleteId = AthleteId)
    {
        var connection = StravaConnection.Create(_userId, athleteId, "access", "refresh", DateTime.UtcNow.AddHours(1), "Athlete");
        await StravaConnectionRepository.Save(connection);
        return connection;
    }

    private static StravaActivityResult Activity(string name = "Morning Run", string sport = "Run") =>
        new(ActivityId, name, sport, new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc), 1900, 1800, 5000f);

    private HandleStravaActivityEvent ActivityHandler() => new(
        UnitOfWork, _state,
        new StravaImportService(_strava, new FakeStravaActivityMapper(), CreateLogger<StravaImportService>(), Routes),
        _strava, CreateLogger<HandleStravaActivityEvent>());

    private Task<HandleStravaActivityEventOutput> Handle(StravaEventAspect aspect, long subscriptionId = SubscriptionId, long owner = AthleteId) =>
        ActivityHandler().Execute(new HandleStravaActivityEventInput(subscriptionId, owner, ActivityId, aspect));

    private async Task<Bloom.Domain.LoggedWorkouts.LoggedWorkout?> ImportedWorkout()
    {
        var found = await LoggedWorkoutRepository.ByExternalId(_userId, StravaActivityMapper.ExternalId(ActivityId));
        return found.HasValue ? found.Value : null;
    }

    [Fact]
    public async Task Create_event_imports_the_activity_as_a_workout()
    {
        await Connect();
        _strava.Has(Activity());

        var output = await Handle(StravaEventAspect.Create);

        Assert.Equal(StravaEventOutcome.Imported, output.Outcome);
        var workout = await ImportedWorkout();
        Assert.NotNull(workout);
        Assert.Equal("Morning Run", workout.Name);
        Assert.Equal(_userId, workout.UserId);
    }

    [Fact]
    public async Task Update_event_updates_name_and_type_of_the_imported_workout_without_duplicating_it()
    {
        await Connect();
        _strava.Has(Activity());
        await Handle(StravaEventAspect.Create);

        _strava.Has(Activity("Evening Ride", "Ride"));
        var output = await Handle(StravaEventAspect.Update);

        Assert.Equal(StravaEventOutcome.Updated, output.Outcome);
        var workout = await ImportedWorkout();
        Assert.NotNull(workout);
        Assert.Equal("Evening Ride", workout.Name);
        Assert.Equal(FakeStravaActivityMapper.ExerciseFor("Ride"), workout.LoggedExercises.Single().ExerciseId.Value);
        var existing = await LoggedWorkoutRepository.GetExistingExternalIds(_userId, [StravaActivityMapper.ExternalId(ActivityId)]);
        Assert.Single(existing);
    }

    [Fact]
    public async Task Update_event_takes_stravas_perceived_exertion_but_keeps_a_rating_made_in_bloom_when_strava_has_none()
    {
        await Connect();
        _strava.Has(Activity() with { PerceivedExertion = 6 });
        await Handle(StravaEventAspect.Create);
        Assert.Equal(6, (await ImportedWorkout())!.SessionRpe!.Value);

        // Rated again in Bloom, then the title is edited on Strava (which no longer reports an effort).
        var workout = (await ImportedWorkout())!;
        workout.RateSession(Bloom.Domain.LoggedWorkouts.ValueObjects.SessionRpe.Create(8));
        await LoggedWorkoutRepository.Save(workout);
        _strava.Has(Activity("Renamed run"));
        await Handle(StravaEventAspect.Update);

        Assert.Equal(8, (await ImportedWorkout())!.SessionRpe!.Value);
    }

    [Fact]
    public async Task Delete_event_deletes_the_imported_workout_without_calling_strava()
    {
        await Connect();
        _strava.Has(Activity());
        await Handle(StravaEventAspect.Create);

        var output = await Handle(StravaEventAspect.Delete);

        Assert.Equal(StravaEventOutcome.Deleted, output.Outcome);
        Assert.Null(await ImportedWorkout());
        Assert.Equal(1, _strava.FetchCount(ActivityId)); // only the create fetched it
    }

    [Fact]
    public async Task Delete_event_for_an_activity_that_was_never_imported_does_nothing()
    {
        await Connect();

        var output = await Handle(StravaEventAspect.Delete);

        Assert.Equal(StravaEventOutcome.NothingToDo, output.Outcome);
    }

    [Fact]
    public async Task Event_with_unknown_subscription_id_is_ignored_and_logged()
    {
        await Connect();
        _strava.Has(Activity());
        var logger = CreateLogger<HandleStravaActivityEvent>();
        var handler = new HandleStravaActivityEvent(UnitOfWork, _state,
            new StravaImportService(_strava, new FakeStravaActivityMapper(), CreateLogger<StravaImportService>(), Routes), _strava, logger);

        var output = await handler.Execute(new HandleStravaActivityEventInput(SubscriptionId + 1, AthleteId, ActivityId, StravaEventAspect.Create));

        Assert.Equal(StravaEventOutcome.Ignored, output.Outcome);
        Assert.Null(await ImportedWorkout());
        Assert.Empty(_strava.Fetches);
        Assert.Contains(logger.LoggedMessages, m => m.Contains("unknown subscription"));
    }

    [Fact]
    public async Task Events_are_ignored_while_no_subscription_is_registered()
    {
        await Connect();
        _state.SubscriptionId = null;

        var output = await Handle(StravaEventAspect.Create, subscriptionId: 0);

        Assert.Equal(StravaEventOutcome.Ignored, output.Outcome);
    }

    [Fact]
    public async Task Event_for_an_unknown_athlete_is_ignored()
    {
        _strava.Has(Activity());

        var output = await Handle(StravaEventAspect.Create, owner: 12345);

        Assert.Equal(StravaEventOutcome.Ignored, output.Outcome);
        Assert.Empty(_strava.Fetches);
    }

    [Fact]
    public async Task Create_event_for_an_activity_strava_no_longer_has_does_nothing()
    {
        await Connect();

        var output = await Handle(StravaEventAspect.Create);

        Assert.Equal(StravaEventOutcome.NothingToDo, output.Outcome);
        Assert.Null(await ImportedWorkout());
    }

    [Fact]
    public async Task Deauthorisation_removes_the_strava_connection()
    {
        await Connect();
        var useCase = new HandleStravaDeauthorization(UnitOfWork, _state, CreateLogger<HandleStravaDeauthorization>());

        var output = await useCase.Execute(new HandleStravaDeauthorizationInput(SubscriptionId, AthleteId));

        Assert.True(output.Removed);
        Assert.False((await StravaConnectionRepository.ByStravaAthleteId(AthleteId)).HasValue);
    }

    [Fact]
    public async Task Deauthorisation_with_unknown_subscription_id_keeps_the_connection()
    {
        await Connect();
        var useCase = new HandleStravaDeauthorization(UnitOfWork, _state, CreateLogger<HandleStravaDeauthorization>());

        var output = await useCase.Execute(new HandleStravaDeauthorizationInput(SubscriptionId + 1, AthleteId));

        Assert.False(output.Removed);
        Assert.True((await StravaConnectionRepository.ByStravaAthleteId(AthleteId)).HasValue);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task On_load_sync_waits_longer_once_a_webhook_subscription_is_active(bool subscribed, bool expectSyncRuns)
    {
        var connection = await Connect();
        var lastSync = DateTime.UtcNow.AddHours(-1);
        connection.UpdateLastSyncedAt(lastSync);
        var state = new FakeStravaWebhookState(subscribed ? SubscriptionId : null);
        var sync = new SyncStravaActivities(UnitOfWork, StubCurrentUser.With(_userId),
            new StravaImportService(_strava, new FakeStravaActivityMapper(), CreateLogger<StravaImportService>(), Routes),
            state, CreateLogger<SyncStravaActivities>());

        await sync.Execute(new SyncStravaActivitiesInput());

        Assert.Equal(expectSyncRuns, connection.LastSyncedAt != lastSync);
    }
}
