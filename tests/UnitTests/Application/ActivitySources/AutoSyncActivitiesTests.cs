using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.ActivitySources;

public sealed class AutoSyncActivitiesTests : ActivitySourceTestBase
{
    private AutoSyncActivities Job(params IActivitySource[] sources) =>
        new(UnitOfWork, sources.Length > 0 ? sources : Sources, Importer(),
            new ReconnectEmails(UnitOfWork, new UnitTests.Application.Mocks.FakeEmailSender(), new NoLinks(), CreateLogger<ReconnectEmails>()), CreateLogger<AutoSyncActivities>());

    private sealed class NoLinks : IAppLinks
    {
        public bool IsConfigured => false;
        public string? ConnectedApps() => null;
        public string? YearInReview(int year) => null;
        public string? PasswordReset(string secret) => null;
        public string? Food() => null;
        public string? WeeklyReview() => null;
        public string? Unsubscribe(string token) => null;
    }

    [Fact]
    public async Task A_new_activity_lands_in_cardio_without_opening_the_app()
    {
        await Connect();
        Source.Has(Activity());

        var imported = await Job().SyncAll(CancellationToken.None);

        Assert.Equal(1, imported);
        Assert.NotNull(await ImportedWorkout());
    }

    [Fact]
    public async Task Nothing_is_imported_while_cardio_is_off()
    {
        await Connect();
        Source.Has(Activity());
        TurnCardioOff();

        await Job().SyncAll(CancellationToken.None);

        Assert.Null(await ImportedWorkout());
        Assert.Empty(Source.ListedSince);
    }

    [Fact]
    public async Task An_activity_uploaded_after_a_sync_that_ran_while_it_was_recorded_still_arrives()
    {
        var connection = await Connect();
        var firstRun = new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc);
        Source.Has(Activity("Monday run", id: "1", start: firstRun));
        await Job().SyncAll(CancellationToken.None);

        // A sync finds nothing while the next run is being recorded; the run started before that sync.
        connection.MarkSynced(DateTime.UtcNow.AddMinutes(-20), newestActivityStart: null);
        Source.Has(Activity("Tuesday run", id: "2", start: firstRun.AddDays(1)));
        await Job().SyncAll(CancellationToken.None);

        Assert.NotNull(await ImportedWorkout("2"));
        Assert.Equal(firstRun, Source.ListedSince[^1]);
    }

    [Fact]
    public async Task An_older_activity_uploaded_late_still_arrives()
    {
        var connection = await Connect();
        var tuesday = new DateTime(2026, 5, 5, 7, 0, 0, DateTimeKind.Utc);
        Source.Has(Activity("Tuesday run", id: "1", start: tuesday));
        await Job().SyncAll(CancellationToken.None);

        Source.Has(Activity("Monday ride", "Road Cycling", "2", tuesday.AddDays(-1)));
        connection.MarkSynced(DateTime.UtcNow.AddHours(-1), null);
        Assert.Equal(1, await Job().SyncAll(CancellationToken.None));

        Assert.NotNull(await ImportedWorkout("2"));
        Assert.Equal(tuesday, connection.SyncedThrough);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_workout_the_person_deleted_does_not_come_back(bool severalAtOnce)
    {
        var connection = await Connect();
        Source.Has(Activity());
        await Job().SyncAll(CancellationToken.None);
        var id = (await ImportedWorkout())!.Id.Value;

        if (severalAtOnce) await new DeleteLoggedWorkouts(UnitOfWork, StubCurrentUser.With(User.Id), CreateLogger<DeleteLoggedWorkouts>()).Execute(new DeleteLoggedWorkoutsInput([id]));
        else await new DeleteLoggedWorkout(UnitOfWork, StubCurrentUser.With(User.Id), CreateLogger<DeleteLoggedWorkout>()).Execute(new DeleteLoggedWorkoutInput(id));
        connection.MarkSynced(DateTime.UtcNow.AddHours(-1), null);

        Assert.Equal(0, await Job().SyncAll(CancellationToken.None));
        Assert.Null(await ImportedWorkout());
        Assert.Equal(0, await InboxActivityRepository.CountPending(User.Id));
    }

    [Fact]
    public async Task A_failing_connection_does_not_stop_the_others()
    {
        var broken = new FakeActivitySource("broken");
        var brokenConnection = Bloom.Domain.ActivitySources.ActivitySourceConnection.Create(
            User.Id, broken.Name, "7", "access", "refresh", DateTime.UtcNow.AddMinutes(-1), "Athlete"); // expired, refresh refused
        await ActivitySourceConnectionRepository.Save(brokenConnection);
        await Connect();
        Source.Has(Activity());

        var imported = await Job(broken, Source).SyncAll(CancellationToken.None);

        Assert.Equal(1, imported);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task Waits_longer_between_syncs_while_the_source_pushes_activities(bool pushes, bool expectSync)
    {
        var connection = await Connect();
        connection.MarkSynced(DateTime.UtcNow.AddHours(-1), null);
        Source.PushesActivities = pushes;

        await Job().SyncAll(CancellationToken.None);

        Assert.Equal(expectSync, Source.ListedSince.Count == 1);
    }
}
