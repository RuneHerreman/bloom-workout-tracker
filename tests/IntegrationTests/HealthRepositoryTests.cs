using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Reviews;
using Bloom.Domain.Shared.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Driven-adapter contract for the Health repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class HealthRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Daily_activity_round_trips_and_is_found_by_source_and_external_id()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 11, 11);
        var activity = DailyActivity.Create(user.Id, day, HealthDataSource.Garmin, "act-1", 9500, 512.3m, 7400.5m, 14, 62, 20, 240);
        await TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(activity));

        await using var ctx = db.NewDomainContext();
        var loaded = await new DailyActivityRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Garmin, "act-1");

        Assert.NotNull(loaded);
        Assert.Equal(activity.Id, loaded.Id);
        Assert.Equal(day, loaded.Date);
        Assert.Equal(HealthDataSource.Garmin, loaded.Source);
        Assert.Equal((9500, 512.3m, 7400.5m, 14, 62), (loaded.Steps, loaded.ActiveKcal, loaded.DistanceM, loaded.Floors, loaded.ActiveMinutes));
        Assert.Equal((20, 240), (loaded.VigorousMinutes, loaded.LightMinutes));
        Assert.Null(await new DailyActivityRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Polar, "act-1"));
    }

    [SkippableFact]
    public async Task Daily_activity_with_the_same_source_and_external_id_violates_the_unique_index_and_can_be_updated_instead()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 11, 11);
        await TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(
            DailyActivity.Create(user.Id, day, HealthDataSource.Garmin, "dup", steps: 1000)));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(
            DailyActivity.Create(user.Id, day, HealthDataSource.Garmin, "dup", steps: 2000))));

        // The same external id from another source is a different record.
        await TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(
            DailyActivity.Create(user.Id, day, HealthDataSource.Polar, "dup", steps: 3000)));

        // An importer finds the existing record and updates it.
        await TestData.Save(db, async ctx =>
        {
            var repo = new DailyActivityRepository(ctx);
            var existing = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Garmin, "dup");
            Assert.NotNull(existing);
            existing.Update(4000, null, null, null, null);
            await repo.Save(existing);
        });

        await using var ctx = db.NewDomainContext();
        var all = await new DailyActivityRepository(ctx).ForUser(user.Id, day, day);
        Assert.Equal(2, all.Count);
        Assert.Equal(4000, all.Single(a => a.Source == HealthDataSource.Garmin).Steps);
    }

    [SkippableFact]
    public async Task Daily_activity_is_filtered_per_user_by_inclusive_date_range()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var days = Enumerable.Range(1, 5).Select(i => new DateOnly(2026, 11, i)).ToArray();
        await TestData.Save(db, async ctx =>
        {
            var repo = new DailyActivityRepository(ctx);
            foreach (var d in days.Reverse())
                await repo.Save(DailyActivity.Create(user.Id, d, HealthDataSource.Garmin, $"a-{d:dd}", steps: 1000));
            await repo.Save(DailyActivity.Create(other.Id, days[2], HealthDataSource.Garmin, "other", steps: 1));
        });

        await using var ctx = db.NewDomainContext();
        var found = await new DailyActivityRepository(ctx).ForUser(user.Id, days[1], days[3]);

        Assert.Equal([days[1], days[2], days[3]], found.Select(a => a.Date));
    }

    [SkippableFact]
    public async Task Sleep_session_round_trips_with_its_wake_date()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var start = new DateTime(2026, 11, 10, 22, 30, 0, DateTimeKind.Utc);
        var end = new DateTime(2026, 11, 11, 6, 10, 0, DateTimeKind.Utc);
        var sleep = SleepSession.Create(user.Id, HealthDataSource.Oura, "sl-1", start, end, 60, 430,
            awakeMin: 30, lightMin: 250, deepMin: 80, remMin: 100, efficiencyPct: 93.5m, score: 84);
        await TestData.Save(db, ctx => new SleepSessionRepository(ctx).Save(sleep));

        await using var ctx = db.NewDomainContext();
        var repo = new SleepSessionRepository(ctx);
        var loaded = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Oura, "sl-1");

        Assert.NotNull(loaded);
        Assert.Equal(start, loaded.StartUtc);
        Assert.Equal(end, loaded.EndUtc);
        Assert.Equal(60, loaded.UtcOffsetMinutes);
        Assert.Equal(new DateOnly(2026, 11, 11), loaded.Date);
        Assert.Equal((430, 30, 250, 80, 100), (loaded.AsleepMin, loaded.AwakeMin, loaded.LightMin, loaded.DeepMin, loaded.RemMin));
        Assert.Equal((93.5m, 84), (loaded.EfficiencyPct, loaded.Score));
        Assert.Single(await repo.ForUser(user.Id, new DateOnly(2026, 11, 11), new DateOnly(2026, 11, 11)));
        Assert.Empty(await repo.ForUser(user.Id, new DateOnly(2026, 11, 10), new DateOnly(2026, 11, 10)));
    }

    [SkippableFact]
    public async Task Sleep_session_with_the_same_source_and_external_id_violates_the_unique_index()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var start = new DateTime(2026, 11, 10, 22, 30, 0, DateTimeKind.Utc);
        var end = start.AddHours(8);
        await TestData.Save(db, ctx => new SleepSessionRepository(ctx).Save(
            SleepSession.Create(user.Id, HealthDataSource.Oura, "dup", start, end, 60, 400)));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new SleepSessionRepository(ctx).Save(
            SleepSession.Create(user.Id, HealthDataSource.Oura, "dup", start, end, 60, 410))));

        await TestData.Save(db, async ctx =>
        {
            var repo = new SleepSessionRepository(ctx);
            var existing = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Oura, "dup");
            Assert.NotNull(existing);
            existing.Update(start, end, 60, 440);
            await repo.Save(existing);
        });

        await using var ctx = db.NewDomainContext();
        var loaded = await new SleepSessionRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Oura, "dup");
        Assert.Equal(440, loaded!.AsleepMin);
    }

    [SkippableFact]
    public async Task Heart_metrics_round_trip_and_are_filtered_by_date_range()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var d1 = new DateOnly(2026, 11, 1);
        var d2 = new DateOnly(2026, 11, 8);
        await TestData.Save(db, async ctx =>
        {
            var repo = new HeartMetricsRepository(ctx);
            await repo.Save(HeartMetrics.Create(user.Id, d2, HealthDataSource.Whoop, "h2", 49, 71.2m, 97m, 14.5m, 0.35m, 47.3m));
            await repo.Save(HeartMetrics.Create(user.Id, d1, HealthDataSource.Whoop, "h1", restingHr: 51));
        });

        await using var ctx = db.NewDomainContext();
        var repo = new HeartMetricsRepository(ctx);

        Assert.Equal([d1, d2], (await repo.ForUser(user.Id, d1, d2)).Select(h => h.Date));
        Assert.Equal([d2], (await repo.ForUser(user.Id, d2, d2)).Select(h => h.Date));
        var loaded = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Whoop, "h2");
        Assert.NotNull(loaded);
        Assert.Equal((49, 71.2m, 97m, 14.5m, 0.35m, 47.3m), (loaded.RestingHr, loaded.HrvRmssdMs, loaded.SpO2Pct, loaded.RespiratoryRate, loaded.SkinTempDeltaC, loaded.Vo2Max));
    }

    [SkippableFact]
    public async Task Heart_metrics_with_the_same_source_and_external_id_violate_the_unique_index()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 11, 1);
        await TestData.Save(db, ctx => new HeartMetricsRepository(ctx).Save(
            HeartMetrics.Create(user.Id, day, HealthDataSource.Whoop, "dup", restingHr: 50)));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new HeartMetricsRepository(ctx).Save(
            HeartMetrics.Create(user.Id, day, HealthDataSource.Whoop, "dup", restingHr: 55))));

        await TestData.Save(db, async ctx =>
        {
            var repo = new HeartMetricsRepository(ctx);
            var existing = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Whoop, "dup");
            Assert.NotNull(existing);
            existing.Update(53, null, null, null, null);
            await repo.Save(existing);
        });

        await using var ctx = db.NewDomainContext();
        Assert.Equal(53, (await new HeartMetricsRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Whoop, "dup"))!.RestingHr);
    }

    [SkippableFact]
    public async Task A_heart_rate_day_round_trips_its_samples_and_a_range_lists_only_summaries()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var date = new DateOnly(2025, 4, 2);
        var day = HeartRateDay.Create(user.Id, date, HealthDataSource.GoogleHealth, HeartRateSamples.Create([10, 15, 20], [60, 70, 80]));
        await TestData.Save(db, ctx => new HeartRateDayRepository(ctx).Save(day));
        // The same day from the same source twice is refused: a re-import replaces instead.
        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new HeartRateDayRepository(ctx).Save(
            HeartRateDay.Create(user.Id, date, HealthDataSource.GoogleHealth, HeartRateSamples.Create([1], [50])))));

        await using var ctx = db.NewDomainContext();
        var repo = new HeartRateDayRepository(ctx);
        var loaded = Assert.Single(await repo.BySourceAndDates(user.Id, HealthDataSource.GoogleHealth, [date]));
        Assert.Equal([60, 70, 80], loaded.Samples.Bpm);
        Assert.Equal([10, 15, 20], loaded.Samples.OffsetsS);
        var summary = Assert.Single(await repo.Summaries(user.Id, date.AddDays(-1), date.AddDays(1)));
        Assert.Equal((date, 3, 70m, 60, 80), (summary.Date, summary.SampleCount, summary.AvgBpm, summary.MinBpm, summary.MaxBpm));
        Assert.Empty(await repo.Summaries(user.Id, date.AddDays(1), date.AddDays(5)));
        var onDate = Assert.Single(await repo.OnDate(user.Id, date));
        Assert.Equal([60, 70, 80], onDate.Samples.Bpm);
        Assert.Empty(await repo.OnDate(user.Id, date.AddDays(1)));
    }
}
