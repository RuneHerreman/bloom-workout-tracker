using Bloom.Application.Health;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>The ingest use cases (#40): batch upserts, idempotency and per-record failures.</summary>
public sealed class HealthIngestTests : ApplicationTestBase
{
    private static readonly DateOnly Day0 = new(2025, 1, 1);

    private async Task<User> SeedUser(bool healthData = true)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 4, new DateOnly(1990, 1, 1));
        if (!healthData) user.UpdatePreferences(new PreferenceChanges { HealthDataModule = false });
        await UserRepository.Save(user);
        return user;
    }

    private IngestDailyActivity Activity(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), CreateLogger<IngestDailyActivity>());
    private IngestSleepSessions Sleep(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), CreateLogger<IngestSleepSessions>());
    private IngestHeartMetrics Heart(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), CreateLogger<IngestHeartMetrics>());
    private IngestBodyMeasurements Body(User u) => new(UnitOfWork, StubCurrentUser.With(u.Id), CreateLogger<IngestBodyMeasurements>());

    private static List<DailyActivityRecordInput> Days(int count, int steps = 8000) =>
        [.. Enumerable.Range(0, count).Select(i => new DailyActivityRecordInput("HealthConnect", $"day-{i}", Day0.AddDays(i), Steps: steps + i))];

    private async Task<IReadOnlyList<DailyActivity>> StoredActivity(User u) =>
        await DailyActivityRepository.ForUser(u.Id, DateOnly.MinValue, DateOnly.MaxValue);

    // ── Daily activity ───────────────────────────────────────────────────────

    [Fact]
    public async Task A_batch_of_500_days_is_stored_and_reported_as_500_created()
    {
        var user = await SeedUser();

        var output = await Activity(user).Execute(new IngestDailyActivityInput(Days(500)));

        Assert.Equal((500, 0, 0), (output.Result.Created, output.Result.Updated, output.Result.Skipped));
        Assert.Empty(output.Result.Failures);
        Assert.Equal(500, (await StoredActivity(user)).Count);
    }

    [Fact]
    public async Task Posting_the_same_batch_twice_updates_instead_of_duplicating()
    {
        var user = await SeedUser();
        await Activity(user).Execute(new IngestDailyActivityInput(Days(500)));

        var output = await Activity(user).Execute(new IngestDailyActivityInput(Days(500, steps: 10_000)));

        Assert.Equal(0, output.Result.Created);
        Assert.Equal(500, output.Result.Updated);
        var stored = await StoredActivity(user);
        Assert.Equal(500, stored.Count);
        Assert.Equal(10_000, stored[0].Steps);
    }

    [Fact]
    public async Task One_invalid_record_is_reported_with_its_index_and_the_rest_is_stored()
    {
        var user = await SeedUser();
        var batch = Days(5);
        batch[2] = batch[2] with { Steps = -5 };

        var output = await Activity(user).Execute(new IngestDailyActivityInput(batch));

        Assert.Equal(4, output.Result.Created);
        var failure = Assert.Single(output.Result.Failures);
        Assert.Equal(2, failure.Index);
        Assert.Equal("day-2", failure.ExternalId);
        Assert.Contains("Steps", failure.Reason, StringComparison.Ordinal);
        Assert.Equal(4, (await StoredActivity(user)).Count);
    }

    [Fact]
    public async Task An_invalid_update_leaves_the_stored_record_untouched()
    {
        var user = await SeedUser();
        await Activity(user).Execute(new IngestDailyActivityInput(Days(1)));

        var output = await Activity(user).Execute(new IngestDailyActivityInput([Days(1)[0] with { Steps = -1 }]));

        Assert.Single(output.Result.Failures);
        Assert.Equal(8000, (await StoredActivity(user)).Single().Steps);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    public async Task A_record_without_external_id_is_rejected(string? externalId)
    {
        var user = await SeedUser();

        var output = await Activity(user).Execute(new IngestDailyActivityInput([new("Garmin", externalId, Day0, Steps: 1)]));

        Assert.Equal(0, output.Result.Created);
        Assert.Contains("externalId", Assert.Single(output.Result.Failures).Reason, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Manual")]
    [InlineData("MyFitnessThing")]
    [InlineData("3")]
    public async Task Unknown_or_manual_sources_are_rejected_per_record(string source)
    {
        var user = await SeedUser();

        var output = await Activity(user).Execute(new IngestDailyActivityInput([new(source, "x", Day0, Steps: 1)]));

        Assert.Equal(0, output.Result.Created);
        Assert.Single(output.Result.Failures);
    }

    [Fact]
    public async Task Source_is_case_insensitive_and_defaults_to_ingest()
    {
        var user = await SeedUser();

        await Activity(user).Execute(new IngestDailyActivityInput([
            new("googlehealth", "a", Day0, Steps: 1),
            new(null, "b", Day0, Steps: 2),
        ]));

        var stored = await StoredActivity(user);
        Assert.Contains(stored, a => a.Source == HealthDataSource.GoogleHealth);
        Assert.Contains(stored, a => a.Source == HealthDataSource.Ingest);
    }

    [Fact]
    public async Task The_same_external_id_from_two_sources_is_two_records()
    {
        var user = await SeedUser();

        var output = await Activity(user).Execute(new IngestDailyActivityInput([
            new("Garmin", "same", Day0, Steps: 1),
            new("Oura", "same", Day0, Steps: 2),
        ]));

        Assert.Equal(2, output.Result.Created);
    }

    [Fact]
    public async Task A_repeat_within_one_batch_updates_the_first()
    {
        var user = await SeedUser();

        var output = await Activity(user).Execute(new IngestDailyActivityInput([
            new("Garmin", "d", Day0, Steps: 1),
            new("Garmin", "d", Day0, Steps: 2),
        ]));

        Assert.Equal((1, 1), (output.Result.Created, output.Result.Updated));
        Assert.Equal(2, (await StoredActivity(user)).Single().Steps);
    }

    [Fact]
    public async Task A_future_date_is_rejected()
    {
        var user = await SeedUser();
        var future = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(3);

        var output = await Activity(user).Execute(new IngestDailyActivityInput([new("Garmin", "f", future, Steps: 1)]));

        Assert.Contains("future", Assert.Single(output.Result.Failures).Reason, StringComparison.Ordinal);
    }

    [Fact]
    public async Task More_than_the_limit_is_rejected_as_a_whole()
    {
        var user = await SeedUser();

        await Assert.ThrowsAsync<InvalidHealthRecordException>(() =>
            Activity(user).Execute(new IngestDailyActivityInput(Days(HealthIngestLimits.MaxRecords + 1))));
    }

    [Fact]
    public async Task With_health_data_turned_off_nothing_is_taken_in()
    {
        var user = await SeedUser(healthData: false);

        await Assert.ThrowsAsync<HealthDataOffException>(() => Activity(user).Execute(new IngestDailyActivityInput(Days(1))));
        Assert.Empty(await StoredActivity(user));
    }

    // ── Sleep ────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Sleep_uses_the_end_offset_for_the_wake_date_and_derives_time_asleep_from_stages()
    {
        var user = await SeedUser();
        var start = new DateTimeOffset(2025, 3, 1, 23, 30, 0, TimeSpan.FromHours(1));
        var end = new DateTimeOffset(2025, 3, 2, 7, 0, 0, TimeSpan.FromHours(1));

        var output = await Sleep(user).Execute(new IngestSleepSessionsInput([
            new("Oura", "night-1", start, end, LightMin: 200, DeepMin: 90, RemMin: 100, AwakeMin: 30),
        ]));

        Assert.Equal(1, output.Result.Created);
        var s = (await SleepSessionRepository.ForUser(user.Id, DateOnly.MinValue, DateOnly.MaxValue)).Single();
        Assert.Equal(new DateOnly(2025, 3, 2), s.Date);
        Assert.Equal(60, s.UtcOffsetMinutes);
        Assert.Equal(390, s.AsleepMin);
        Assert.Equal(DateTimeKind.Utc, s.StartUtc.Kind);
    }

    [Fact]
    public async Task Sleep_that_ends_before_it_starts_is_reported()
    {
        var user = await SeedUser();
        var t = new DateTimeOffset(2025, 3, 2, 7, 0, 0, TimeSpan.Zero);

        var output = await Sleep(user).Execute(new IngestSleepSessionsInput([new("Oura", "bad", t, t.AddHours(-8), AsleepMin: 60)]));

        Assert.Equal(0, Assert.Single(output.Result.Failures).Index);
    }

    // ── Heart ────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Heart_metrics_are_upserted_on_source_and_external_id()
    {
        var user = await SeedUser();
        await Heart(user).Execute(new IngestHeartMetricsInput([new("Garmin", "h1", Day0, RestingHr: 52)]));

        var output = await Heart(user).Execute(new IngestHeartMetricsInput([new("Garmin", "h1", Day0, RestingHr: 50, HrvRmssdMs: 61.25m)]));

        Assert.Equal(1, output.Result.Updated);
        var h = (await HeartMetricsRepository.ForUser(user.Id, DateOnly.MinValue, DateOnly.MaxValue)).Single();
        Assert.Equal(50, h.RestingHr);
        Assert.Equal(61.3m, h.HrvRmssdMs);
    }

    // ── Body ─────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Body_weigh_ins_are_upserted_per_day_and_the_newest_becomes_current_weight()
    {
        var user = await SeedUser();
        await Body(user).Execute(new IngestBodyMeasurementsInput([new(Day0, 80m), new(Day0.AddDays(1), 79.5m)]));

        var output = await Body(user).Execute(new IngestBodyMeasurementsInput([new(Day0.AddDays(1), 79.2m, 18m)]));

        Assert.Equal((0, 1), (output.Result.Created, output.Result.Updated));
        Assert.Equal(2, (await BodyMeasurementRepository.ForUser(user.Id)).Count);
        Assert.Equal(79.2m, (await UserRepository.ById(user.Id)).Value.Weight);
    }

    [Fact]
    public async Task Body_days_logged_by_hand_win_and_are_skipped()
    {
        var user = await SeedUser();
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Day0, 81m, null, BodyMeasurementSource.Manual));

        var output = await Body(user).Execute(new IngestBodyMeasurementsInput([new(Day0, 70m)]));

        Assert.Equal(1, output.Result.Skipped);
        Assert.Equal(81m, (await BodyMeasurementRepository.OnDate(user.Id, Day0))!.WeightKg);
    }

    [Fact]
    public async Task Back_filling_older_body_days_keeps_the_current_weight()
    {
        var user = await SeedUser();
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Day0.AddDays(10), 77m, null, BodyMeasurementSource.Manual));

        await Body(user).Execute(new IngestBodyMeasurementsInput([new(Day0, 90m)]));

        Assert.Equal(80m, (await UserRepository.ById(user.Id)).Value.Weight);
    }

    [Fact]
    public async Task An_impossible_weight_is_reported_and_the_rest_stored()
    {
        var user = await SeedUser();

        var output = await Body(user).Execute(new IngestBodyMeasurementsInput([new(Day0, 80m), new(Day0.AddDays(1), 5m)]));

        Assert.Equal(1, output.Result.Created);
        Assert.Equal(1, Assert.Single(output.Result.Failures).Index);
    }
}
