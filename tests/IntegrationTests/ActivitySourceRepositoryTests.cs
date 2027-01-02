using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Driven-adapter contract for activity-source connections: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class ActivitySourceRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Tokens_are_encrypted_at_rest_and_decrypted_on_load()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var accountId = Random.Shared.NextInt64(1, long.MaxValue).ToString();
        var connection = ActivitySourceConnection.Create(user.Id, "strava", accountId, "access-secret", "refresh-secret",
            DateTime.UtcNow.AddHours(6), "Test Athlete");
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var stored = await ctx.Database
            .SqlQuery<string>($"""SELECT "AccessToken" AS "Value" FROM "ActivitySourceConnections" WHERE "ExternalAccountId" = {accountId}""")
            .SingleAsync();
        Assert.NotEqual("access-secret", stored);

        var loaded = await new ActivitySourceConnectionRepository(ctx).ByExternalAccount("strava", accountId);
        Assert.True(loaded.HasValue);
        Assert.Equal("access-secret", loaded.Value.AccessToken);
        Assert.Equal("refresh-secret", loaded.Value.RefreshToken);
        Assert.Equal(loaded.Value.Id, (await new ActivitySourceConnectionRepository(ctx).ByUserId(user.Id, "strava")).Value.Id);
    }

    [SkippableFact]
    public async Task A_connection_whose_token_never_expires_and_has_no_refresh_token_survives_a_round_trip()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var never = new DateTime(9999, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var connection = ActivitySourceConnection.Create(user.Id, "intervals-icu", $"i{Random.Shared.NextInt64()}", "access-secret", "", never, "Test Athlete");
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var loaded = (await new ActivitySourceConnectionRepository(ctx).ByUserId(user.Id, "intervals-icu")).Value;
        Assert.Equal(("access-secret", "", never), (loaded.AccessToken, loaded.RefreshToken, loaded.ExpiresAt));
        Assert.False(loaded.IsExpired());
    }

    [SkippableFact]
    public async Task What_was_sent_to_a_calendar_round_trips_and_makes_room_for_another_accounts()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2027, 1, 5);
        PublishedWorkout Sent(string account, string id) => PublishedWorkout.Create(user.Id, "intervals-icu", account, day, day.AddDays(1), id, new string('A', 64));
        await TestData.Save(db, ctx => new PublishedWorkoutRepository(ctx).Save(Sent("i1", "7")));

        // The same day for a new account, in one save with dropping the old one.
        await using (var ctx = db.NewDomainContext())
        {
            var repo = new PublishedWorkoutRepository(ctx);
            await repo.Remove(Assert.Single(await repo.OfUser(user.Id, "intervals-icu")));
            await repo.Save(Sent("i2", "8"));
            await ctx.SaveChangesAsync();
        }

        await using var after = db.NewDomainContext();
        var loaded = Assert.Single(await new PublishedWorkoutRepository(after).OfUser(user.Id, "intervals-icu"));
        Assert.Equal(("i2", "8", day, day.AddDays(1)), (loaded.ExternalAccountId, loaded.ExternalId, loaded.PlannedOn, loaded.Date));
    }

    [SkippableFact]
    public async Task A_publish_problem_round_trips()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var at = new DateTime(2027, 1, 4, 8, 0, 0, DateTimeKind.Utc);
        var connection = ActivitySourceConnection.Create(user.Id, "intervals-icu", Guid.NewGuid().ToString(), "a", "", at.AddYears(1), "Athlete");
        // The enum's zero, which EF could take for "not set".
        connection.MarkPublishFailed(PublishProblem.AccessRefused, at);
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var loaded = (await new ActivitySourceConnectionRepository(ctx).ByUserId(user.Id, "intervals-icu")).Value;
        Assert.Equal((PublishProblem.AccessRefused, at), (loaded.PublishProblem, loaded.PublishProblemAt));
    }

    [SkippableFact]
    public async Task Every_inbox_mode_round_trips_including_the_enums_zero()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var conns = Enum.GetValues<InboxMode>().Select(mode =>
        {
            var c = ActivitySourceConnection.Create(user.Id, $"src-{mode}", Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
            c.SetInboxRules(mode, 20, []);
            return c;
        }).ToList();
        await TestData.Save(db, async ctx => { foreach (var c in conns) await new ActivitySourceConnectionRepository(ctx).Save(c); });

        await using var ctx = db.NewDomainContext();
        var all = await new ActivitySourceConnectionRepository(ctx).All();
        foreach (var c in conns) Assert.Equal(c.InboxMode, all.Single(x => x.Id == c.Id).InboxMode);
    }

    [SkippableFact]
    public async Task One_person_can_connect_several_sources_and_the_sync_cursor_round_trips()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var strava = ActivitySourceConnection.Create(user.Id, "strava", Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
        var garmin = ActivitySourceConnection.Create(user.Id, "garmin", Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
        var newest = new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc);
        strava.MarkSynced(DateTime.UtcNow, newest);
        await TestData.Save(db, async ctx =>
        {
            await new ActivitySourceConnectionRepository(ctx).Save(strava);
            await new ActivitySourceConnectionRepository(ctx).Save(garmin);
        });

        await using var ctx = db.NewDomainContext();
        var all = await new ActivitySourceConnectionRepository(ctx).All();
        Assert.Contains(all, c => c.Id == garmin.Id);
        Assert.Equal(newest, all.Single(c => c.Id == strava.Id).SyncedThrough);
    }

    [SkippableFact]
    public async Task The_inbox_round_trips_and_an_activity_is_keyed_once_per_source()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var item = InboxActivity.Create(user.Id, "google-health", "g-1", "Run", "Outdoor Run", "running",
            new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc), 2100, 1800, 5000, 148, 380);
        await TestData.Save(db, ctx => new InboxActivityRepository(ctx).Save(item));

        await using var ctx = db.NewDomainContext();
        var repo = new InboxActivityRepository(ctx);
        var loaded = Assert.Single(await repo.Pending(user.Id));
        Assert.Equal((148, 380, 35, "running"), (loaded.AvgHeartRate, loaded.Kcal, loaded.DurationMinutes, loaded.Category));
        Assert.Equal(1, await repo.CountPending(user.Id));
        Assert.Contains("g-1", await repo.KnownIds(user.Id, "google-health", ["g-1", "g-2"]));
        Assert.DoesNotContain("g-1", await repo.KnownIds(user.Id, "strava", ["g-1"]));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, c => new InboxActivityRepository(c).Save(
            InboxActivity.Create(user.Id, "google-health", "g-1", "Again", "Outdoor Run", "running", DateTime.UtcNow, 60, 60, 0, null, null))));

        loaded.Dismiss();
        await repo.Save(loaded);
        await ctx.SaveChangesAsync();
        await using var after = db.NewDomainContext();
        Assert.Equal(0, await new InboxActivityRepository(after).CountPending(user.Id));
    }

    [SkippableFact]
    public async Task An_owed_track_is_found_until_it_is_settled_and_stays_on_the_workout()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Run", [LoggedExercise.Create(exercise.Id, 0,
            [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(30), 5m, DistanceUnit.Km)])], null, DateTime.UtcNow);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));
        var item = InboxActivity.Create(user.Id, "strava", "owed-1", "Run", "Outdoor Run", "running", DateTime.UtcNow, 1800, 1800, 5000, null, null, true);
        item.Accept(workout.Id.Value);
        await TestData.Save(db, ctx => new InboxActivityRepository(ctx).Save(item));

        await using (var ctx = db.NewDomainContext())
        {
            var owed = Assert.Single(await new InboxActivityRepository(ctx).OwedTracks(user.Id, "strava", 20));
            var loaded = (await new LoggedWorkoutRepository(ctx).ById(workout.Id)).Value;
            Assert.True(loaded.AttachTrack("gpx"));
            owed.SettleTrack();
            await new LoggedWorkoutRepository(ctx).Save(loaded);
            await new InboxActivityRepository(ctx).Save(owed);
            await ctx.SaveChangesAsync();
        }

        await using var after = db.NewDomainContext();
        Assert.Empty(await new InboxActivityRepository(after).OwedTracks(user.Id, "strava", 20));
        Assert.Equal("gpx", (await new LoggedWorkoutRepository(after).ById(workout.Id)).Value.LoggedExercises.Single().GpxData);
    }

    [SkippableFact]
    public async Task Inbox_rules_round_trip_on_the_connection_and_new_connections_ask_first()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var conn = ActivitySourceConnection.Create(user.Id, "google-health", Guid.NewGuid().ToString("N"), "a", "r", DateTime.UtcNow.AddHours(1), "Google Health");
        Assert.Equal((InboxMode.Inbox, 20, true), (conn.InboxMode, conn.InboxMinMinutes, conn.InboxReviewOverlaps));
        conn.SetInboxRules(InboxMode.Auto, 25, ["strength", "running"]);
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(conn));

        await using var ctx2 = db.NewDomainContext();
        var loaded = (await new ActivitySourceConnectionRepository(ctx2).ByUserId(user.Id, "google-health")).Value;
        Assert.Equal((InboxMode.Auto, 25), (loaded.InboxMode, loaded.InboxMinMinutes));
        Assert.Equal(["running", "strength"], loaded.InboxCategoryList);
    }
}
