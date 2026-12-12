using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

/// <param name="Steps">Days of steps created or updated.</param>
/// <param name="Sleep">Sleeps created or updated.</param>
/// <param name="Heart">Days of heart metrics created or updated.</param>
/// <param name="Body">Days of the body log (weight, body fat) created or updated.</param>
/// <param name="Exercise">New workouts (logged by a rule, or waiting in the inbox).</param>
public sealed record GoogleHealthImportResult(int Steps, int Sleep, int Heart, int Body = 0, int Exercise = 0)
{
    public static readonly GoogleHealthImportResult None = new(0, 0, 0, 0, 0);
    public GoogleHealthImportResult Plus(GoogleHealthImportResult o) => new(Steps + o.Steps, Sleep + o.Sleep, Heart + o.Heart, Body + o.Body, Exercise + o.Exercise);
}

/// <summary>
/// Fetches a date range from Google Health and upserts it as health records with source GoogleHealth.
/// Idempotent: every record has a stable external id, so importing a range twice updates instead of duplicating.
/// Callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
public class GoogleHealthImportService(
    IGoogleHealthClient client,
    SubstituteHeartRate substituteHeartRate,
    ActivityImporter activities,
    IEnumerable<IActivitySource> sources,
    ILogger<GoogleHealthImportService> logger)
{
    /// <summary>How far back a new connection is filled in.</summary>
    public const int BackfillDays = 90;
    /// <summary>A sync re-reads this many days before the last one, because watches upload late and Google recomputes daily values.</summary>
    public const int OverlapDays = 3;
    /// <summary>Raw heart-rate samples (about 17,000 a day) are filled in this many days back on a new connection, then kept current by every sync.</summary>
    public const int HeartRateBackfillDays = 14;

    private const HealthDataSource Source = HealthDataSource.GoogleHealth;

    /// <summary>A usable access token, refreshed (and saved) when it has expired.</summary>
    public async Task<string> EnsureValidToken(ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        if (!conn.IsExpired()) return conn.AccessToken;

        logger.LogInformation("Refreshing Google Health token for user {UserId}", conn.UserId);
        var refreshed = await client.TryRefreshToken(conn.RefreshToken, ct)
            ?? throw new GoogleHealthReconnectRequiredException("Google Health no longer accepts Bloom's access. Connect it again in Profile → Connected apps.");

        conn.UpdateTokens(refreshed.AccessToken, refreshed.RefreshToken, refreshed.ExpiresAt);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return conn.AccessToken;
    }

    /// <summary>Imports local dates [from, to] (inclusive) of the requested kinds.</summary>
    public async Task<GoogleHealthImportResult> Import(
        ActivitySourceConnection conn, DateOnly from, DateOnly to, GoogleHealthData what, IUnitOfWork uow, CancellationToken ct)
    {
        if (what == GoogleHealthData.None || to < from) return GoogleHealthImportResult.None;
        var token = await EnsureValidToken(conn, uow, ct);
        var end = to.AddDays(1);

        var steps = what.HasFlag(GoogleHealthData.Steps) ? await ImportSteps(conn.UserId, token, from, end, uow, ct) : 0;
        var sleep = what.HasFlag(GoogleHealthData.Sleep) ? await ImportSleep(conn.UserId, token, from, end, uow, ct) : 0;
        var heart = what.HasFlag(GoogleHealthData.Heart) ? await ImportHeart(conn.UserId, token, from, end, uow, ct) : 0;
        var body = what.HasFlag(GoogleHealthData.Body) ? await ImportBody(conn.UserId, token, from, end, uow, ct) : 0;
        var exercise = what.HasFlag(GoogleHealthData.Exercise) ? await ImportExercises(conn, uow, ct) : 0;

        // Fresh heart data means the watch just synced, so activities waiting for heart rate may have it now.
        if (what.HasFlag(GoogleHealthData.Heart))
        {
            await StoreHeartRate(conn.UserId, token, from, to, uow, ct);
            await BorrowHeartRate(conn, token, uow, ct);
        }

        logger.LogInformation("Google Health import {From}–{To} | User: {UserId} - Steps: {Steps} - Sleep: {Sleep} - Heart: {Heart}",
            from, to, conn.UserId, steps, sleep, heart);
        return new GoogleHealthImportResult(steps, sleep, heart, body, exercise);
    }

    /// <summary>
    /// Workouts are activities like any other source's: they go through the activity importer, which applies the person's
    /// inbox rules. Never fails the import: Google refusing the request only means no new workouts.
    /// </summary>
    private async Task<int> ImportExercises(ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        try
        {
            return await activities.CatchUp(sources.Named(GoogleHealthSource.Name), conn, uow, ct);
        }
        catch (GoogleHealthApiException ex)
        {
            logger.LogWarning("Google Health workouts not imported | User: {UserId} - {Reason}", conn.UserId, ex.Message);
            return 0;
        }
    }

    /// <summary>
    /// Stores every heart-rate sample of local dates [from, to] (clamped to <see cref="HeartRateBackfillDays"/> back), one record per UTC day,
    /// replacing a day that changed. Never fails the import: a problem here only means the heart-rate chart lacks those days.
    /// </summary>
    private async Task StoreHeartRate(UserId userId, string token, DateOnly from, DateOnly to, IUnitOfWork uow, CancellationToken ct)
    {
        try
        {
            var first = from > to.AddDays(-HeartRateBackfillDays) ? from : to.AddDays(-HeartRateBackfillDays);
            var dates = Enumerable.Range(0, to.DayNumber - first.DayNumber + 1).Select(first.AddDays).ToList();
            var repo = uow.Repo<IHeartRateDayRepository>();
            var known = (await repo.BySourceAndDates(userId, Source, dates, ct)).ToDictionary(d => d.Date);
            foreach (var date in dates)
            {
                ct.ThrowIfCancellationRequested();
                var start = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
                var samples = GoogleHealthMapping.ToHeartRateSamples(start, await client.GetHeartRate(token, start, start.AddDays(1), ct));
                if (samples is null) continue;
                if (known.TryGetValue(date, out var existing))
                {
                    if (existing.SampleCount == samples.Count && existing.Samples.OffsetsS[^1] == samples.OffsetsS[^1]) continue;
                    existing.Replace(samples);
                    await repo.Save(existing);
                }
                else await repo.Save(HeartRateDay.Create(userId, date, Source, samples));
                await uow.Do(ct);
            }
        }
        catch (GoogleHealthApiException ex)
        {
            logger.LogWarning("Heart-rate samples not stored | User: {UserId} - {Reason}", userId, ex.Message);
        }
    }

    /// <summary>Never fails the import: a problem here only means activities keep waiting for heart rate.</summary>
    private async Task BorrowHeartRate(ActivitySourceConnection conn, string token, IUnitOfWork uow, CancellationToken ct)
    {
        try
        {
            await substituteHeartRate.Run(conn, token, uow, ct);
        }
        catch (GoogleHealthApiException ex)
        {
            logger.LogWarning("Heart rate for activities not fetched | User: {UserId} - {Reason}", conn.UserId, ex.Message);
        }
    }

    /// <summary>Removes one sleep after Google reports it deleted. Returns whether there was one.</summary>
    public static async Task<bool> RemoveSleep(UserId userId, string recordId, IUnitOfWork uow, CancellationToken ct)
    {
        var repo = uow.Repo<ISleepSessionRepository>();
        var existing = await repo.BySourceAndExternalId(userId, Source, GoogleHealthMapping.SleepId(recordId), ct);
        if (existing is null) return false;
        await repo.Remove(existing);
        return true;
    }

    private async Task<int> ImportSteps(UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        var days = await client.GetDailySteps(token, from, end, ct);
        var repo = uow.Repo<IDailyActivityRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, Source, [.. days.Select(d => GoogleHealthMapping.StepsId(d.Date))], ct))
            .ToDictionary(a => a.ExternalId);
        var count = 0;
        foreach (var day in days.Where(d => d.Steps > 0 && d.Steps <= int.MaxValue))
        {
            var id = GoogleHealthMapping.StepsId(day.Date);
            if (known.TryGetValue(id, out var existing))
            {
                if (existing.Steps == day.Steps) continue;
                existing.Update((int)day.Steps, null, null, null, null);
                await repo.Save(existing);
            }
            else
            {
                var created = DailyActivity.Create(userId, day.Date, Source, id, steps: (int)day.Steps);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }

    private async Task<int> ImportSleep(UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        // Sleeps are found by when they ended; a night that ends early on `from` started the evening before.
        var records = await client.GetSleep(token,
            new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(-14),
            new DateTimeOffset(end.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(14), ct);
        var mapped = records.Select(GoogleHealthMapping.ToSleep).OfType<MappedSleep>().ToList();
        var repo = uow.Repo<ISleepSessionRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, Source, [.. mapped.Select(m => m.ExternalId)], ct)).ToDictionary(s => s.ExternalId);
        var count = 0;
        foreach (var m in mapped)
        {
            try
            {
                if (known.TryGetValue(m.ExternalId, out var existing))
                {
                    existing.Update(m.StartUtc, m.EndUtc, m.UtcOffsetMinutes, m.AsleepMin, m.AwakeMin, m.LightMin, m.DeepMin, m.RemMin);
                    await repo.Save(existing);
                }
                else
                {
                    var created = SleepSession.Create(userId, Source, m.ExternalId, m.StartUtc, m.EndUtc, m.UtcOffsetMinutes,
                        m.AsleepMin, m.AwakeMin, m.LightMin, m.DeepMin, m.RemMin);
                    known[m.ExternalId] = created;
                    await repo.Save(created);
                }
                count++;
            }
            catch (ArgumentException ex)
            {
                logger.LogWarning("Skipping Google Health sleep {ExternalId}: {Reason}", m.ExternalId, ex.Message);
            }
        }
        return count;
    }

    private async Task<int> ImportHeart(UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        var days = GoogleHealthMapping.HeartDaysFull(
            await client.GetDailyRestingHeartRate(token, from, end, ct),
            await client.GetDailyHrv(token, from, end, ct),
            await Extra(() => client.GetDailyOxygenSaturation(token, from, end, ct), "oxygen saturation"),
            await Extra(() => client.GetDailyRespiratoryRate(token, from, end, ct), "respiratory rate"),
            await Extra(() => client.GetDailyVo2Max(token, from, end, ct), "VO2 max"));
        var repo = uow.Repo<IHeartMetricsRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, Source, [.. days.Select(d => GoogleHealthMapping.HeartId(d.Date))], ct))
            .ToDictionary(h => h.ExternalId);
        var count = 0;
        static decimal? R(decimal? v, int d) => v is { } x ? Math.Round(x, d) : null;
        foreach (var (date, rhr, hrv, spO2, resp, vo2) in days)
        {
            var id = GoogleHealthMapping.HeartId(date);
            if (known.TryGetValue(id, out var existing))
            {
                if (existing.RestingHr == rhr && existing.HrvRmssdMs == R(hrv, 1) && existing.SpO2Pct == R(spO2, 1)
                    && existing.RespiratoryRate == R(resp, 1) && existing.Vo2Max == R(vo2, 1)) continue;
                existing.Update(rhr, hrv, spO2, resp, existing.SkinTempDeltaC, vo2);
                await repo.Save(existing);
            }
            else
            {
                var created = HeartMetrics.Create(userId, date, Source, id, restingHr: rhr, hrvRmssdMs: hrv, spO2Pct: spO2, respiratoryRate: resp, vo2Max: vo2);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }

    /// <summary>The optional daily types: one that fails (or that Google doesn't answer as expected) only leaves its numbers out.</summary>
    private async Task<IReadOnlyList<GoogleDailyValue>> Extra(Func<Task<IReadOnlyList<GoogleDailyValue>>> fetch, string what)
    {
        try
        {
            return await fetch();
        }
        catch (GoogleHealthApiException ex)
        {
            logger.LogWarning("Google Health {What} not imported: {Reason}", what, ex.Message);
            return [];
        }
    }

    /// <summary>
    /// Weigh-ins and body fat into the body log, one entry per local day. A day you logged yourself (or that another import wrote) is never
    /// changed; a day this source wrote earlier is updated. The latest day becomes your current weight, as when you log it by hand.
    /// </summary>
    private async Task<int> ImportBody(UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        IReadOnlyList<GoogleWeightSample> weights;
        IReadOnlyList<GoogleBodyFatSample> fat = [];
        try
        {
            var start = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(-14);
            var stop = new DateTimeOffset(end.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(14);
            weights = await client.GetWeights(token, start, stop, ct);
            if (weights.Count > 0) fat = await client.GetBodyFat(token, start, stop, ct);
        }
        catch (GoogleHealthApiException ex)
        {
            logger.LogWarning("Google Health weight not imported: {Reason}", ex.Message);
            return 0;
        }

        var wanted = GoogleHealthMapping.BodyDays(weights, fat).Where(d => d.Date >= from && d.Date < end).ToList();
        if (wanted.Count == 0) return 0;

        var repo = uow.Repo<IBodyMeasurementRepository>();
        var days = (await repo.ForUser(userId, ct: ct)).ToDictionary(m => m.Date);
        var saved = new HashSet<DateOnly>();
        foreach (var (date, kg, pct) in wanted)
        {
            if (days.TryGetValue(date, out var existing))
            {
                if (existing.Source != BodyMeasurementSource.GoogleHealth) continue;
                if (existing.WeightKg == Math.Round(kg, 2) && (pct is null || existing.BodyFatPct == Math.Round(pct.Value, 1))) continue;
                existing.Update(kg, pct);
                await repo.Save(existing);
            }
            else
            {
                var created = BodyMeasurement.Create(userId, date, kg, pct, BodyMeasurementSource.GoogleHealth);
                days[date] = created;
                await repo.Save(created);
            }
            saved.Add(date);
        }
        if (saved.Count == 0) return 0;

        var newest = days.Values.MaxBy(m => m.Date)!;
        if (saved.Contains(newest.Date))
        {
            var users = uow.Repo<IUserRepository>();
            var user = await users.ById(userId);
            if (user.HasValue)
            {
                user.Value.SyncWeight(newest.WeightKg);
                await users.Save(user.Value);
            }
        }
        await ExpenditureSync.MarkStale(uow, userId, ct);
        return saved.Count;
    }
}
