using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.GoogleHealth;

/// <summary>Google Health adapter use cases (#42): connect + backfill, sync, notifications, refresh, disconnect.</summary>
public sealed class GoogleHealthUseCaseTests : ApplicationTestBase
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);
    private readonly FakeGoogleHealth _google = new();

    private async Task<User> SeedUser(bool healthData = true)
    {
        var user = User.Create($"{Guid.NewGuid():N}@example.com", $"u{Guid.NewGuid():N}"[..12], "hash", "Alice", "Smith", 70m, 170, 3, new DateOnly(1990, 1, 1));
        if (!healthData) user.UpdatePreferences(new PreferenceChanges { HealthDataModule = false });
        await UserRepository.Save(user);
        return user;
    }

    private static HealthChange Change(string account, bool deleted, string dataType, string? recordId) =>
        new(FakeGoogleHealth.SourceKey, account, GoogleHealthWebhookController.DataOf(dataType), deleted, recordId, Today, Today, dataType);

    private HealthDataImporter Import() => CreateGoogleHealthImportService(_google);
    private ConnectThenBackfill Connect(User u) => new(this, u);
    private SyncHealthSource Sync(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), Import(), _inbox);

    private readonly FakeInbox _inbox = new();

    private sealed class FakeInbox : IHealthChangeInbox
    {
        public Queue<HealthChange> Pending { get; } = new();
        public void Enqueue(HealthChange change) => Pending.Enqueue(change);
    }

    private ConnectHealthSource ConnectOnly(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), [_google], _inbox, CreateLogger<ConnectHealthSource>());

    /// <summary>Runs what the background processor would: the queued backfill.</summary>
    private async Task Drain()
    {
        while (_inbox.Pending.TryDequeue(out var change))
        {
            // Like the processor, a failing import is logged, not passed on.
            try { await Notify().Execute(new HandleHealthChangeInput(change)); }
            catch (HealthSourceApiException) { }
        }
    }

    private sealed class ConnectThenBackfill(GoogleHealthUseCaseTests t, User u)
    {
        public async Task<ConnectHealthSourceOutput> Execute(ConnectHealthSourceInput input)
        {
            var output = await t.ConnectOnly(u).Execute(input);
            await t.Drain();
            return output;
        }
    }
    private HandleHealthChange Notify() => new(UnitOfWork, [_google], Import(), _inbox, CreateLogger<HandleHealthChange>());
    private DisconnectHealthSource Disconnect(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), [_google], CreateLogger<DisconnectHealthSource>());
    private AutoSyncHealthSources AutoSync() => new(UnitOfWork, [_google], Import(),
        new ReconnectEmails(UnitOfWork, _sender, new Links(), CreateLogger<ReconnectEmails>()), CreateLogger<AutoSyncHealthSources>());

    private readonly FakeEmailSender _sender = new();

    private sealed class Links : IAppLinks
    {
        public bool IsConfigured => true;
        public string? ConnectedApps() => "https://bloom.example.test/profile/apps";
        public string? YearInReview(int year) => null;
        public string? PasswordReset(string secret) => null;
        public string? Food() => null;
        public string? WeeklyReview() => null;
        public string? Unsubscribe(string token) => null;
    }

    [Fact]
    public async Task The_auto_sync_mails_once_about_a_refused_token()
    {
        _google.WebhooksEnabled = false;
        var user = await SeedUser();
        user.UpdatePreferences(new PreferenceChanges { ConnectionProblemNotification = true });
        await Synced(user, TimeSpan.FromHours(1), tokenExpires: DateTime.UtcNow.AddHours(-1));
        _google.RefreshFails = true;

        await AutoSync().SyncAll(CancellationToken.None);
        await AutoSync().SyncAll(CancellationToken.None);

        Assert.Equal("Reconnect Google Health to Bloom", Assert.Single(_sender.Sent).Subject);
    }
    private SyncConnectedSources SyncOnOpen(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), [], [_google],
        CreateActivityImporter(), Import(), CreateLogger<SyncConnectedSources>());

    /// <summary>A connection whose last catch-up was <paramref name="ago"/>.</summary>
    private async Task<ActivitySourceConnection> Synced(User u, TimeSpan ago, DateTime? tokenExpires = null)
    {
        var conn = GoogleConnection(u.Id, $"acc-{Guid.NewGuid():N}", "t", "r", tokenExpires ?? DateTime.UtcNow.AddHours(1));
        conn.MarkHealthSynced(DateTime.UtcNow - ago);
        await ActivitySourceConnectionRepository.Save(conn);
        return conn;
    }

    private async Task<(int Activity, int Sleep, int Heart)> Stored(User u) => (
        (await DailyActivityRepository.BySource(u.Id, HealthDataSource.GoogleHealth)).Count,
        (await SleepSessionRepository.BySource(u.Id, HealthDataSource.GoogleHealth)).Count,
        (await HeartMetricsRepository.BySource(u.Id, HealthDataSource.GoogleHealth)).Count);

    // ── Connect ─────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Connecting_only_queues_the_import_so_the_redirect_answers_at_once()
    {
        var user = await SeedUser();
        _google.WithDays(10, Today);

        await ConnectOnly(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Equal((0, 0, 0), await Stored(user));
        Assert.Equal(HealthData.All, Assert.Single(_inbox.Pending).Data);
    }

    [Fact]
    public async Task Connecting_imports_all_history_of_steps_sleep_resting_hr_and_hrv()
    {
        var user = await SeedUser();
        _google.WithDays(120, Today);

        var output = await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Equal(ConnectHealthSourceOutcome.Connected, output.Outcome);
        Assert.Equal((120, 120, 120), await Stored(user));
        var conn = (await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).Value;
        Assert.Equal(FakeGoogleHealth.HealthUserId, conn.ExternalAccountId);
        Assert.NotNull(conn.LastSyncedAt);
        Assert.Equal((FakeGoogleHealth.HealthUserId, conn.SubscriptionId!), Assert.Single(_google.Subscribed));
    }

    [Fact]
    public async Task Connecting_also_brings_in_old_heart_rate_samples_back_to_the_first_day_with_steps()
    {
        var user = await SeedUser();
        _google.WithDays(120, Today);
        var old = Today.AddDays(-100);
        _google.HeartRate.Add(new HeartRateSample(new DateTimeOffset(old.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero), 70));

        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Equal(old, Assert.Single(await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).Date);
        Assert.Equal(Today.AddDays(-119), DateOnly.FromDateTime(_google.HeartRateRanges.Min(r => r.From).UtcDateTime));
    }

    [Fact]
    public async Task Imported_sleep_keeps_its_stages_and_heart_metrics_join_resting_hr_and_hrv()
    {
        var user = await SeedUser();
        _google.WithDays(1, Today);

        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        var sleep = (await SleepSessionRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).Single();
        Assert.Equal((Today, 420, 240, 60, 120, 60), (sleep.Date, sleep.AsleepMin, sleep.LightMin!.Value, sleep.DeepMin!.Value, sleep.RemMin!.Value, sleep.AwakeMin!.Value));
        Assert.Equal(60, sleep.UtcOffsetMinutes);
        var heart = (await HeartMetricsRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).Single();
        Assert.Equal((50, 60m), (heart.RestingHr!.Value, heart.HrvRmssdMs!.Value));
    }

    [Fact]
    public async Task A_failed_first_import_keeps_the_connection_and_a_later_sync_backfills()
    {
        var user = await SeedUser();
        _google.WithDays(10, Today);
        _google.HeartFails = true;

        var output = await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Equal(ConnectHealthSourceOutcome.Connected, output.Outcome);
        var conn = (await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).Value;
        Assert.Null(conn.LastSyncedAt);

        _google.HeartFails = false;
        await Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey));
        await Drain();

        Assert.Equal((10, 10, 10), await Stored(user));
    }

    [Fact]
    public async Task Without_every_read_scope_nothing_is_stored()
    {
        var user = await SeedUser();
        _google.GrantedScopes = ["activity", "sleep"];

        var output = await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Equal(ConnectHealthSourceOutcome.MissingScope, output.Outcome);
        Assert.False((await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).HasValue);
    }

    [Fact]
    public async Task With_health_data_off_connecting_stores_the_link_but_imports_nothing()
    {
        var user = await SeedUser(healthData: false);
        _google.WithDays(10, Today);

        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.True((await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).HasValue);
        Assert.Equal((0, 0, 0), await Stored(user));
        await Assert.ThrowsAsync<HealthDataOffException>(() => Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey)));
    }

    [Fact]
    public async Task Without_webhooks_the_connection_has_no_subscription()
    {
        var user = await SeedUser();
        _google.WebhooksEnabled = false;

        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Null((await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).Value.SubscriptionId);
    }

    // ── Sync ────────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Syncing_twice_duplicates_nothing()
    {
        var user = await SeedUser();
        _google.WithDays(30, Today);
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        await Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey));
        var second = await Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey));

        Assert.Equal((30, 30, 30), await Stored(user));
        // Unchanged days aren't rewritten; sleep is always re-read for its window.
        Assert.Equal(0, second.Imported.Steps);
        Assert.Equal(0, second.Imported.Heart);
    }

    [Fact]
    public async Task A_sync_rereads_a_few_days_before_the_last_one()
    {
        var user = await SeedUser();
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));
        _google.StepRanges.Clear();

        await Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey));

        var (from, to) = Assert.Single(_google.StepRanges);
        Assert.Equal(Today.AddDays(-HealthDataImporter.OverlapDays), from);
        Assert.Equal(Today.AddDays(2), to); // exclusive end, one day past UTC
    }

    [Fact]
    public async Task An_expired_token_is_refreshed_transparently()
    {
        var user = await SeedUser();
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));
        var conn = (await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).Value;
        conn.UpdateTokens("old-access", null, DateTime.UtcNow.AddMinutes(-1));
        _google.AccessTokensUsed.Clear();

        await Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey));

        Assert.Equal(1, _google.Refreshes);
        Assert.Equal("access-r1", Assert.Single(_google.AccessTokensUsed));
        Assert.Equal("access-r1", conn.AccessToken);
        Assert.Equal("refresh-1", conn.RefreshToken); // Google didn't send a new one, so the old one stays
    }

    [Fact]
    public async Task A_refused_refresh_asks_to_reconnect()
    {
        var user = await SeedUser();
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));
        (await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).Value.UpdateTokens("old", null, DateTime.UtcNow.AddMinutes(-1));
        _google.RefreshFails = true;

        await Assert.ThrowsAsync<HealthSourceReconnectRequiredException>(() => Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey)));
    }

    [Fact]
    public async Task The_auto_sync_skips_people_with_health_data_off_and_survives_a_failure()
    {
        _google.WebhooksEnabled = false;
        await Synced(await SeedUser(), TimeSpan.FromHours(1));
        await Synced(await SeedUser(healthData: false), TimeSpan.FromHours(1));
        await Synced(await SeedUser(), TimeSpan.FromHours(1), tokenExpires: DateTime.UtcNow.AddHours(-1));
        _google.RefreshFails = true; // only the expired one needs a refresh

        Assert.Equal(new HealthAutoSyncResult(1, 1, 1, 0), await AutoSync().SyncAll(CancellationToken.None));
    }

    [Theory]
    [InlineData(false, 2, false)]   // polled: a few minutes apart
    [InlineData(false, 10, true)]
    [InlineData(true, 60, false)]   // pushed: only the 6-hour safety net
    [InlineData(true, 7 * 60, true)]
    public async Task The_auto_sync_follows_the_cooldown(bool pushed, int minutesAgo, bool synced)
    {
        _google.WebhooksEnabled = false;
        var conn = await Synced(await SeedUser(), TimeSpan.FromMinutes(minutesAgo));
        if (pushed) conn.SetSubscription("sub");

        Assert.Equal(synced ? 1 : 0, (await AutoSync().SyncAll(CancellationToken.None)).Synced);
    }

    [Fact]
    public async Task The_auto_sync_leaves_a_fresh_connection_to_its_backfill_but_redoes_one_that_was_lost()
    {
        _google.WebhooksEnabled = false;
        var user = await SeedUser();
        var conn = GoogleConnection(user.Id, "acc", "t", "r", DateTime.UtcNow.AddHours(1));
        await ActivitySourceConnectionRepository.Save(conn);

        Assert.True(HealthSync.Due(conn, DateTime.UtcNow + HealthSync.BackfillGrace));
        Assert.Equal(0, (await AutoSync().SyncAll(CancellationToken.None)).Synced);
    }

    [Fact]
    public async Task The_auto_sync_subscribes_a_connection_made_before_webhooks_were_on()
    {
        var user = await SeedUser();
        var conn = await Synced(user, TimeSpan.FromMinutes(1));

        var result = await AutoSync().SyncAll(CancellationToken.None);

        Assert.Equal(1, result.Subscribed);
        Assert.NotNull(conn.SubscriptionId);
        Assert.Single(_google.Subscribed);
        Assert.Equal(0, (await AutoSync().SyncAll(CancellationToken.None)).Subscribed);
    }

    [Fact]
    public async Task Opening_the_app_catches_up_a_due_source_and_leaves_a_recent_one()
    {
        var user = await SeedUser();
        var conn = await Synced(user, TimeSpan.FromHours(1));

        await SyncOnOpen(user).Execute(new SyncConnectedSourcesInput());
        Assert.True(conn.HealthSyncedAt > DateTime.UtcNow.AddMinutes(-1));

        var again = await SyncOnOpen(user).Execute(new SyncConnectedSourcesInput());
        Assert.Equal((0, 0, 0), (again.Activities, again.HealthRecords, again.Reconnect.Count));
    }

    [Fact]
    public async Task Opening_the_app_names_a_source_that_refused_access()
    {
        var user = await SeedUser();
        await Synced(user, TimeSpan.FromHours(1), tokenExpires: DateTime.UtcNow.AddHours(-1));
        _google.RefreshFails = true;

        var output = await SyncOnOpen(user).Execute(new SyncConnectedSourcesInput());

        Assert.Equal(FakeGoogleHealth.SourceKey, Assert.Single(output.Reconnect).Source);
    }

    // ── Notifications ───────────────────────────────────────────────────────────

    private async Task<User> Connected()
    {
        var user = await SeedUser();
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));
        return user;
    }

    [Fact]
    public async Task A_sleep_notification_brings_in_the_new_session()
    {
        var user = await Connected();
        var wake = new DateTimeOffset(Today.Year, Today.Month, Today.Day, 6, 45, 0, TimeSpan.FromHours(2));
        _google.Sleep.Add(new SleepRecord("new-night", wake.AddHours(-7), wake, []));

        var output = await Notify().Execute(new HandleHealthChangeInput(
            Change(FakeGoogleHealth.HealthUserId, false, "sleep", null)));

        Assert.Equal(HealthChangeOutcome.Imported, output.Outcome);
        var s = (await SleepSessionRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).Single();
        Assert.Equal(("sleep:new-night", 420), (s.ExternalId, s.AsleepMin));
    }

    [Fact]
    public async Task A_sleep_delete_notification_removes_that_session()
    {
        var user = await Connected();
        var wake = new DateTimeOffset(Today.Year, Today.Month, Today.Day, 7, 0, 0, TimeSpan.Zero);
        _google.Sleep.Add(new SleepRecord("gone", wake.AddHours(-8), wake, []));
        await Notify().Execute(new(Change(FakeGoogleHealth.HealthUserId, false, "sleep", null)));

        var output = await Notify().Execute(new(Change(FakeGoogleHealth.HealthUserId, true, "sleep", "gone")));

        Assert.Equal(HealthChangeOutcome.Deleted, output.Outcome);
        Assert.Empty(await SleepSessionRepository.BySource(user.Id, HealthDataSource.GoogleHealth));
    }

    [Theory]
    [InlineData("someone-else", "steps")]
    [InlineData(FakeGoogleHealth.HealthUserId, "heart-rate")]
    public async Task Notifications_for_unknown_people_or_unread_types_are_ignored(string healthUserId, string dataType)
    {
        await Connected();

        var output = await Notify().Execute(new(Change(healthUserId, false, dataType, null)));

        Assert.Equal(HealthChangeOutcome.Ignored, output.Outcome);
    }

    // ── Food (nutrition log) ────────────────────────────────────────────────────

    private static NutritionRecord Eaten(string id, DateOnly day, int hour, string name, decimal kcal, decimal protein) =>
        new(id, new DateTimeOffset(day.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.FromHours(1)), name, null, null,
            kcal, protein, 10m, 5m, null, new Dictionary<string, decimal> { ["sodium"] = 300m });

    [Fact]
    public async Task Food_logged_in_another_app_lands_in_the_food_log_as_imported_entries()
    {
        var user = await SeedUser();
        _google.Nutrition.Add(Eaten("a", Today.AddDays(-1), 8, "Skyr", 120m, 20m));
        _google.Nutrition.Add(Eaten("b", Today.AddDays(-1), 13, "Tijger brood", 305m, 9m));
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        var day = await FoodDayRepository.OnDate(user.Id, Today.AddDays(-1));

        Assert.NotNull(day);
        Assert.Equal(["Skyr", "Tijger brood"], day.Entries.Select(e => e.Name));
        Assert.All(day.Entries, e => Assert.True(e.Imported));
        Assert.Equal(300m, day.Entries[0].Nutrients["sodium"]);
    }

    [Fact]
    public async Task A_day_with_food_logged_in_bloom_is_left_alone_and_a_second_sync_duplicates_nothing()
    {
        var user = await SeedUser();
        var own = Bloom.Domain.Nutrition.FoodDay.Create(user.Id, Today.AddDays(-2));
        own.QuickAdd(null, "Mine", Bloom.Domain.Nutrition.ValueObjects.Nutrients.Create(500m, 30m, 50m, 10m), own.Date.ToDateTime(new TimeOnly(12, 0)));
        await FoodDayRepository.Save(own);
        _google.Nutrition.Add(Eaten("a", Today.AddDays(-2), 9, "Theirs", 200m, 10m));
        _google.Nutrition.Add(Eaten("b", Today.AddDays(-1), 9, "Skyr", 120m, 20m));
        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        await Sync(user).Execute(new SyncHealthSourceInput(FakeGoogleHealth.SourceKey));

        Assert.Equal(["Mine"], (await FoodDayRepository.OnDate(user.Id, Today.AddDays(-2)))!.Entries.Select(e => e.Name));
        Assert.Single((await FoodDayRepository.OnDate(user.Id, Today.AddDays(-1)))!.Entries);
    }

    [Fact]
    public async Task With_nutrition_off_no_food_is_imported()
    {
        var user = await SeedUser();
        user.UpdatePreferences(new PreferenceChanges { NutritionModule = false });
        await UserRepository.Save(user);
        _google.Nutrition.Add(Eaten("a", Today.AddDays(-1), 8, "Skyr", 120m, 20m));

        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Null(await FoodDayRepository.OnDate(user.Id, Today.AddDays(-1)));
    }

    [Fact]
    public async Task Without_food_access_the_rest_still_imports()
    {
        var user = await SeedUser();
        _google.WithDays(5, Today);
        _google.NutritionFails = true;

        await Connect(user).Execute(new ConnectHealthSourceInput(FakeGoogleHealth.SourceKey, "code"));

        Assert.Equal((5, 5, 5), await Stored(user));
    }

    // ── Disconnect ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task Disconnecting_deletes_tokens_and_the_subscription_and_keeps_the_data()
    {
        _google.WithDays(5, Today);
        var user = await Connected();
        var subscriptionId = (await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).Value.SubscriptionId!;

        var output = await Disconnect(user).Execute(new DisconnectHealthSourceInput(FakeGoogleHealth.SourceKey));

        Assert.False((await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).HasValue);
        Assert.Equal(subscriptionId, Assert.Single(_google.Unsubscribed));
        Assert.Equal(0, output.DeletedRecords);
        Assert.Equal((5, 5, 5), await Stored(user));
    }

    [Fact]
    public async Task Disconnecting_with_delete_data_removes_only_what_came_from_google()
    {
        _google.WithDays(3, Today);
        var user = await Connected();
        await DailyActivityRepository.Save(DailyActivity.Create(user.Id, Today, HealthDataSource.Garmin, "garmin-1", steps: 1));

        var output = await Disconnect(user).Execute(new DisconnectHealthSourceInput(FakeGoogleHealth.SourceKey, DeleteData: true));

        Assert.Equal(9, output.DeletedRecords);
        Assert.Equal((0, 0, 0), await Stored(user));
        Assert.Single(await DailyActivityRepository.BySource(user.Id, HealthDataSource.Garmin));
    }

    [Fact]
    public async Task Disconnecting_still_works_when_google_cant_be_reached()
    {
        var user = await Connected();
        _google.UnsubscribeFails = true;

        await Disconnect(user).Execute(new DisconnectHealthSourceInput(FakeGoogleHealth.SourceKey));

        Assert.False((await ActivitySourceConnectionRepository.ByUserId(user.Id, "google-health")).HasValue);
    }

    [Fact]
    public async Task Disconnecting_when_not_connected_is_not_found()
    {
        var user = await SeedUser();

        await Assert.ThrowsAsync<HealthSourceNotConnectedException>(() => Disconnect(user).Execute(new DisconnectHealthSourceInput(FakeGoogleHealth.SourceKey)));
    }

    private async Task<ActivitySourceConnection> Connected(User user)
    {
        var conn = GoogleConnection(user.Id, $"acc-{Guid.NewGuid():N}", "token", "refresh", DateTime.UtcNow.AddHours(1));
        await ActivitySourceConnectionRepository.Save(conn);
        return conn;
    }

    private async Task<Dictionary<DateOnly, DailyActivity>> Days(User user) =>
        (await DailyActivityRepository.ForUser(user.Id, Today.AddDays(-900), Today)).ToDictionary(a => a.Date);

    [Fact]
    public async Task A_sync_stores_active_minutes_next_to_the_steps_and_neither_wipes_the_other()
    {
        var user = await SeedUser();
        var conn = await Connected(user);
        _google.WithDays(3, Today);
        _google.ActiveMinutes.AddRange([new(Today, 180, 20, 5), new(Today.AddDays(-1), 200, 0, 0)]);

        await Import().Import(conn, Today.AddDays(-400), Today, HealthData.Steps, UnitOfWork, default);

        var days = await Days(user);
        Assert.Equal((8000, 25, 5, 180), (days[Today].Steps, days[Today].ActiveMinutes, days[Today].VigorousMinutes, days[Today].LightMinutes));
        Assert.Equal(0, days[Today.AddDays(-1)].ActiveMinutes);
        Assert.Null(days[Today.AddDays(-2)].ActiveMinutes);
        // Not asked for the year before there were any steps.
        Assert.Equal((Today.AddDays(-2), Today.AddDays(1)), Assert.Single(_google.ActiveMinuteRanges));

        // The steps go on counting while the minutes can't be read: what was stored stays.
        _google.Steps[0] = new StepsDay(Today, 9100);
        _google.ExtrasFail = true;
        var second = await Import().Import(conn, Today.AddDays(-2), Today, HealthData.Steps, UnitOfWork, default);
        Assert.Equal(1, second.Steps);
        Assert.Equal((9100, 25), ((await Days(user))[Today].Steps, (await Days(user))[Today].ActiveMinutes));
    }

    [Fact]
    public async Task More_minutes_than_a_day_has_are_left_out_and_the_steps_kept()
    {
        var user = await SeedUser();
        var conn = await Connected(user);
        _google.WithDays(1, Today);
        _google.ActiveMinutes.Add(new(Today, 1000, 400, 100));

        await Import().Import(conn, Today, Today, HealthData.Steps, UnitOfWork, default);

        Assert.Equal((8000, null), ((await Days(user))[Today].Steps, (await Days(user))[Today].ActiveMinutes));
    }

    [Fact]
    public async Task Days_imported_before_Bloom_read_active_minutes_get_them_once()
    {
        var user = await SeedUser();
        var conn = await Connected(user);
        _google.WithDays(100, Today);
        await Import().Import(conn, Today.AddDays(-100), Today, HealthData.Steps, UnitOfWork, default);
        for (var i = 0; i < 100; i++) _google.ActiveMinutes.Add(new(Today.AddDays(-i), 100, 30, 10));

        // A failure is tried again at the next sync.
        _google.ExtrasFail = true;
        await Import().BackfillActiveMinutes(conn, UnitOfWork, default);
        Assert.False(conn.ActiveMinutesBackfilled);

        _google.ExtrasFail = false;
        await Import().BackfillActiveMinutes(conn, UnitOfWork, default);
        Assert.True(conn.ActiveMinutesBackfilled);
        Assert.All((await Days(user)).Values, d => Assert.Equal((40, 10, 100), (d.ActiveMinutes, d.VigorousMinutes, d.LightMinutes)));
        Assert.All((await Days(user)).Values, d => Assert.NotNull(d.Steps));

        _google.ActiveMinuteRanges.Clear();
        await Import().BackfillActiveMinutes(conn, UnitOfWork, default);
        Assert.Empty(_google.ActiveMinuteRanges);
    }

    [Fact]
    public async Task With_health_data_off_no_active_minutes_are_fetched()
    {
        var user = await SeedUser(healthData: false);
        await Connected(user);

        await AutoSync().SyncAll(CancellationToken.None);

        Assert.Empty(_google.ActiveMinuteRanges);
    }

    [Fact]
    public async Task Older_nights_without_a_stage_timeline_are_read_again_once()
    {
        var user = await SeedUser();
        var conn = GoogleConnection(user.Id, $"acc-{Guid.NewGuid():N}", "token", "refresh", DateTime.UtcNow.AddHours(1));
        await ActivitySourceConnectionRepository.Save(conn);
        _google.WithDays(5, Today);
        await Import().Import(conn, Today.AddDays(-5), Today, HealthData.Sleep, UnitOfWork, default);
        // Imported before Bloom kept the timeline: stage totals only.
        foreach (var s in await SleepSessionRepository.BySource(user.Id, HealthDataSource.GoogleHealth))
            s.Update(s.StartUtc, s.EndUtc, s.UtcOffsetMinutes, s.AsleepMin, s.AwakeMin, s.LightMin, s.DeepMin, s.RemMin, stages: null);

        await Import().BackfillSleepStages(conn, UnitOfWork, default);

        var nights = await SleepSessionRepository.BySource(user.Id, HealthDataSource.GoogleHealth);
        Assert.Equal(5, nights.Count);
        Assert.All(nights, n => Assert.NotNull(n.Stages));
        Assert.True(conn.SleepStagesBackfilled);

        // Done once: a night that loses its timeline later isn't fetched again by this.
        nights[0].Update(nights[0].StartUtc, nights[0].EndUtc, nights[0].UtcOffsetMinutes, nights[0].AsleepMin, nights[0].AwakeMin, nights[0].LightMin, nights[0].DeepMin, nights[0].RemMin, stages: null);
        await Import().BackfillSleepStages(conn, UnitOfWork, default);
        Assert.Null(nights[0].Stages);
    }
}
