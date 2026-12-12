using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;
using Bloom.Application.Health;
using Bloom.Domain.Body;
using Bloom.Domain.GoogleHealth;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.GoogleHealth;

/// <summary>Raw heart-rate samples imported from Google Health, one record per UTC day, and the daily summary Insights reads.</summary>
public sealed class HeartRateStorageTests : ApplicationTestBase
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);
    private readonly FakeGoogleHealth _google = new();

    private async Task<(User, GoogleHealthConnection)> Seed()
    {
        var user = User.Create($"{Guid.NewGuid():N}@example.com", $"u{Guid.NewGuid():N}"[..12], "hash", "Alice", "Smith", 70m, 170, 3, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        return (user, GoogleHealthConnection.Create(user.Id, "hu", "token", "refresh", DateTime.UtcNow.AddHours(1)));
    }

    private GoogleHealthImportService Import() =>
        new(_google, new SubstituteHeartRate(_google, TimeProvider.System, CreateLogger<SubstituteHeartRate>()), CreateImportGoogleExercises(_google), CreateLogger<GoogleHealthImportService>());

    private void Day(DateOnly date, params int[] bpm)
    {
        var start = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        for (var i = 0; i < bpm.Length; i++) _google.HeartRate.Add(new GoogleHeartRateSample(start.AddHours(8).AddSeconds(i * 5), bpm[i]));
    }

    [Fact]
    public async Task Every_sample_is_stored_per_day_and_summarised()
    {
        var (user, conn) = await Seed();
        Day(Today, 60, 70, 80);
        Day(Today.AddDays(-1), 100, 120);

        await Import().Import(conn, Today.AddDays(-1), Today, GoogleHealthData.Heart, UnitOfWork, default);

        var today = (await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).Single(d => d.Date == Today);
        Assert.Equal([60, 70, 80], today.Samples.Bpm);
        Assert.Equal([28_800, 28_805, 28_810], today.Samples.OffsetsS);
        Assert.Equal((3, 70m, 60, 80), (today.SampleCount, today.AvgBpm, today.MinBpm, today.MaxBpm));
        Assert.Equal(2, (await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).Count);
    }

    [Fact]
    public async Task Importing_again_replaces_a_day_that_grew_and_never_duplicates()
    {
        var (user, conn) = await Seed();
        Day(Today, 60, 70);
        await Import().Import(conn, Today, Today, GoogleHealthData.Heart, UnitOfWork, default);
        await Import().Import(conn, Today, Today, GoogleHealthData.Heart, UnitOfWork, default);
        Assert.Single(await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth));

        _google.HeartRate.Add(new GoogleHeartRateSample(new DateTimeOffset(Today.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(9), 90)); // a late upload
        await Import().Import(conn, Today, Today, GoogleHealthData.Heart, UnitOfWork, default);

        var day = Assert.Single(await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth));
        Assert.Equal(3, day.SampleCount);
    }

    [Fact]
    public async Task Only_the_last_two_weeks_are_filled_in_and_a_day_without_samples_stores_nothing()
    {
        var (user, conn) = await Seed();
        Day(Today.AddDays(-30), 60);
        Day(Today.AddDays(-5), 60);

        await Import().Import(conn, Today.AddDays(-40), Today, GoogleHealthData.Heart, UnitOfWork, default);

        var stored = await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth);
        Assert.Equal(Today.AddDays(-5), Assert.Single(stored).Date);
    }

    [Fact]
    public async Task A_failing_request_never_fails_the_import()
    {
        var (_, conn) = await Seed();
        _google.HeartRateFails = true;

        var result = await Import().Import(conn, Today, Today, GoogleHealthData.Heart, UnitOfWork, default);

        Assert.Equal(GoogleHealthImportResult.None, result);
    }

    [Fact]
    public async Task The_health_view_lists_each_day_from_the_preferred_source_without_samples()
    {
        var (user, conn) = await Seed();
        Day(Today, 60, 80);
        await Import().Import(conn, Today, Today, GoogleHealthData.Heart, UnitOfWork, default);

        var output = await new GetHealthData(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new GetHealthDataInput(Today.AddDays(-3), Today));

        var day = Assert.Single(output.HeartRate);
        Assert.Equal((Today, "GoogleHealth", 2, 70m, 60, 80), (day.Date, day.Source, day.SampleCount, day.AvgBpm, day.MinBpm, day.MaxBpm));
    }

    [Fact]
    public void Samples_must_be_in_order_inside_their_day_and_plausible()
    {
        Assert.Throws<ArgumentException>(() => HeartRateSamples.Create([5, 5], [60, 61]));
        Assert.Throws<ArgumentOutOfRangeException>(() => HeartRateSamples.Create([86_400], [60]));
        Assert.Throws<ArgumentOutOfRangeException>(() => HeartRateSamples.Create([1], [0]));
        Assert.Throws<ArgumentException>(() => HeartRateSamples.Create([], []));
    }

    [Fact]
    public async Task Disconnecting_and_deleting_data_removes_the_samples_too()
    {
        var (user, conn) = await Seed();
        await GoogleHealthConnectionRepository.Save(conn);
        Day(Today, 60, 80);
        await Import().Import(conn, Today, Today, GoogleHealthData.Heart, UnitOfWork, default);

        await new DisconnectGoogleHealth(UnitOfWork, StubCurrentUser.With(user.Id), _google, CreateLogger<DisconnectGoogleHealth>())
            .Execute(new DisconnectGoogleHealthInput(true));

        Assert.Empty(await HeartRateDayRepository.BySource(user.Id, HealthDataSource.GoogleHealth));
    }

    // ── Weight, body fat, VO2 max, SpO2 and respiratory rate ─────────────────────

    private static DateTimeOffset At(DateOnly d, int hour, int offsetHours = 1) =>
        new(d.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.FromHours(offsetHours));

    [Fact]
    public async Task Daily_extras_join_the_heart_record_of_their_day()
    {
        var (user, conn) = await Seed();
        _google.RestingHr.Add(new GoogleDailyValue(Today, 52));
        _google.OxygenSaturation.Add(new GoogleDailyValue(Today, 96.2m));
        _google.RespiratoryRate.Add(new GoogleDailyValue(Today, 14.1m));
        _google.Vo2Max.Add(new GoogleDailyValue(Today.AddDays(-1), 47.3m)); // a day with only VO2 max still counts

        await Import().Import(conn, Today.AddDays(-1), Today, GoogleHealthData.Heart, UnitOfWork, default);

        var days = (await HeartMetricsRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).ToDictionary(h => h.Date);
        Assert.Equal((52, 96.2m, 14.1m, (decimal?)null), (days[Today].RestingHr, days[Today].SpO2Pct, days[Today].RespiratoryRate, days[Today].Vo2Max));
        Assert.Equal(47.3m, days[Today.AddDays(-1)].Vo2Max);
    }

    [Fact]
    public async Task A_failing_extra_type_leaves_its_numbers_out_but_keeps_the_rest()
    {
        var (user, conn) = await Seed();
        _google.RestingHr.Add(new GoogleDailyValue(Today, 52));
        _google.ExtrasFail = true;

        await Import().Import(conn, Today, Today, GoogleHealthData.All, UnitOfWork, default);

        Assert.Equal(52, Assert.Single(await HeartMetricsRepository.BySource(user.Id, HealthDataSource.GoogleHealth)).RestingHr);
    }

    [Fact]
    public async Task Weigh_ins_become_body_log_entries_by_local_day_with_that_days_body_fat_and_set_the_current_weight()
    {
        var (user, conn) = await Seed();
        _google.Weights.Add(new GoogleWeightSample(At(Today, 7), 80.0m));
        _google.Weights.Add(new GoogleWeightSample(At(Today, 20), 81.25m)); // the day's last wins
        _google.BodyFat.Add(new GoogleBodyFatSample(At(Today, 7), 18.46m));
        _google.Weights.Add(new GoogleWeightSample(At(Today.AddDays(-1), 8), 79m)); // no body fat that day

        var result = await Import().Import(conn, Today.AddDays(-1), Today, GoogleHealthData.Body, UnitOfWork, default);

        Assert.Equal(2, result.Body);
        var entries = (await BodyMeasurementRepository.ForUser(user.Id)).ToDictionary(m => m.Date);
        Assert.Equal((81.25m, 18.5m, BodyMeasurementSource.GoogleHealth), (entries[Today].WeightKg, entries[Today].BodyFatPct!.Value, entries[Today].Source));
        Assert.Null(entries[Today.AddDays(-1)].BodyFatPct);
        Assert.Equal(81.25m, (await UserRepository.ById(user.Id)).Value.Weight);

        // Again: nothing changes, nothing duplicates.
        Assert.Equal(0, (await Import().Import(conn, Today.AddDays(-1), Today, GoogleHealthData.Body, UnitOfWork, default)).Body);
        Assert.Equal(2, (await BodyMeasurementRepository.ForUser(user.Id)).Count);
    }

    [Fact]
    public async Task A_day_you_logged_yourself_is_never_changed_and_absurd_weights_are_ignored()
    {
        var (user, conn) = await Seed();
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Today, 90m, null, BodyMeasurementSource.Manual));
        _google.Weights.Add(new GoogleWeightSample(At(Today, 7), 80m));
        _google.Weights.Add(new GoogleWeightSample(At(Today.AddDays(-1), 7), 5m));

        var result = await Import().Import(conn, Today.AddDays(-1), Today, GoogleHealthData.Body, UnitOfWork, default);

        Assert.Equal(0, result.Body);
        Assert.Equal(90m, Assert.Single(await BodyMeasurementRepository.ForUser(user.Id)).WeightKg);
    }

    [Fact]
    public async Task A_failing_weight_request_never_fails_the_import()
    {
        var (_, conn) = await Seed();
        _google.ExtrasFail = true;

        var result = await Import().Import(conn, Today, Today, GoogleHealthData.Body, UnitOfWork, default);

        Assert.Equal(0, result.Body);
    }
}
