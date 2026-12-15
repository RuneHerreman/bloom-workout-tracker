using System.Collections.Concurrent;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <param name="Steps">Days of steps created or updated.</param>
/// <param name="Sleep">Sleeps created or updated.</param>
/// <param name="Heart">Days of heart metrics created or updated.</param>
/// <param name="Body">Days of the body log (weight, body fat) created or updated.</param>
/// <param name="Exercise">New workouts (logged by a rule, or waiting in the inbox).</param>
/// <param name="Food">Days of the food log filled or updated from the source's nutrition log.</param>
public sealed record HealthImportResult(int Steps, int Sleep, int Heart, int Body = 0, int Exercise = 0, int Food = 0)
{
    public static readonly HealthImportResult None = new(0, 0, 0, 0, 0, 0);
    public HealthImportResult Plus(HealthImportResult o) =>
        new(Steps + o.Steps, Sleep + o.Sleep, Heart + o.Heart, Body + o.Body, Exercise + o.Exercise, Food + o.Food);
}

/// <summary>
/// Fetches a date range from a health source and upserts it as health records marked as coming from it.
/// Idempotent: every record has a stable external id, so importing a range twice updates instead of duplicating.
/// Callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
public class HealthDataImporter(
    IEnumerable<IHealthDataSource> healthSources,
    SubstituteHeartRate substituteHeartRate,
    ActivityImporter activities,
    IEnumerable<IActivitySource> sources,
    ILogger<HealthDataImporter> logger)
{
    /// <summary>A new connection reads everything the source has: this is older than any watch data.</summary>
    public static readonly DateOnly HistoryStart = new(2000, 1, 1);
    /// <summary>A sync re-reads this many days before the last one, because watches upload late and sources recompute daily values.</summary>
    public const int OverlapDays = 3;
    /// <summary>Raw heart-rate samples (about 17,000 a day) an import covers; older ones arrive through <see cref="ImportHeartRateHistory"/>.</summary>
    public const int HeartRateBackfillDays = 14;

    /// <summary>A usable access token, refreshed (and saved) when it has expired.</summary>
    public async Task<string> EnsureValidToken(ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        if (!conn.IsExpired()) return conn.AccessToken;

        var client = healthSources.Named(conn.Source);
        logger.LogInformation("Refreshing {Source} token for user {UserId}", client.Name, conn.UserId);
        var refreshed = await client.TryRefreshToken(conn.RefreshToken, ct)
            ?? throw new HealthSourceReconnectRequiredException($"{client.DisplayName} no longer accepts Bloom's access. Connect it again in Profile → Connected apps.");

        conn.UpdateTokens(refreshed.AccessToken, refreshed.RefreshToken, refreshed.ExpiresAt);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return conn.AccessToken;
    }

    /// <summary>Imports local dates [from, to] (inclusive) of the requested kinds.</summary>
    public async Task<HealthImportResult> Import(
        ActivitySourceConnection conn, DateOnly from, DateOnly to, HealthData what, IUnitOfWork uow, CancellationToken ct)
    {
        if (what == HealthData.None || to < from) return HealthImportResult.None;
        var client = healthSources.Named(conn.Source);
        using var _ = await OneAtATime(conn, ct);
        var result = await ImportOne(client, conn, from, to, what, uow, ct);
        await uow.Do(ct);
        return result;
    }

    /// <summary>
    /// Old raw heart-rate samples of local dates [from, to], newest first; days already stored are not asked for again.
    /// Keep the range short: every stored day stays in memory until the caller's scope ends.
    /// </summary>
    public async Task ImportHeartRateHistory(ActivitySourceConnection conn, DateOnly from, DateOnly to, IUnitOfWork uow, CancellationToken ct)
    {
        var client = healthSources.Named(conn.Source);
        using var _ = await OneAtATime(conn, ct);
        var token = await EnsureValidToken(conn, uow, ct);
        var stored = (await uow.Repo<IHeartRateDayRepository>().Summaries(conn.UserId, from, to, ct))
            .Where(d => d.Source == client.Origin).Select(d => d.Date).ToHashSet();
        var dates = Enumerable.Range(0, to.DayNumber - from.DayNumber + 1).Select(i => to.AddDays(-i)).Where(d => !stored.Contains(d)).ToList();
        await StoreHeartRate(client, conn.UserId, token, dates, uow, ct);
    }

    /// <summary>How far back <see cref="BackfillSleepStages"/> reads; older nights keep their stage totals.</summary>
    public const int SleepStagesBackfillDays = 730;
    /// <summary>Nights per request while backfilling stages.</summary>
    public const int SleepStagesChunkDays = 60;

    /// <summary>
    /// Once per connection: reads again the older nights that have stage totals but no stage timeline (imported before
    /// Bloom stored it), so their day view shows the night over time. Nights the source has no stages for stay as they are.
    /// </summary>
    public async Task BackfillSleepStages(ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        if (conn.SleepStagesBackfilled) return;
        var client = healthSources.Named(conn.Source);
        var oldest = HealthAccess.Today().AddDays(-SleepStagesBackfillDays);
        var missing = (await uow.Repo<ISleepSessionRepository>().BySource(conn.UserId, client.Origin, ct))
            .Where(s => s.Stages is null && (s.DeepMin ?? s.LightMin ?? s.RemMin) is not null)
            .Select(s => s.Date).Where(d => d >= oldest).ToList();
        if (missing.Count > 0)
        {
            using var _ = await OneAtATime(conn, ct);
            var token = await EnsureValidToken(conn, uow, ct);
            for (var from = missing.Min(); from <= missing.Max(); from = from.AddDays(SleepStagesChunkDays))
            {
                var to = from.AddDays(SleepStagesChunkDays - 1);
                try { await ImportSleep(client, conn.UserId, token, from, to.AddDays(1), uow, ct); }
                catch (HealthSourceApiException ex)
                {
                    // Try again next sync rather than mark it done with nights still missing.
                    logger.LogWarning("Sleep stages not backfilled | User: {UserId} - {Reason}", conn.UserId, ex.Message);
                    return;
                }
                await uow.Do(ct);
            }
            logger.LogInformation("Sleep stages backfilled | User: {UserId} - Nights: {Nights}", conn.UserId, missing.Count);
        }
        conn.MarkSleepStagesBackfilled();
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
    }

    /// <summary>One import per person and source: a second one waits, then finds what the first saved.</summary>
    private static async Task<IDisposable> OneAtATime(ActivitySourceConnection conn, CancellationToken ct)
    {
        var gate = Running.GetOrAdd((conn.UserId, conn.Source), _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        return new Release(gate);
    }

    private sealed class Release(SemaphoreSlim gate) : IDisposable
    {
        public void Dispose() => gate.Release();
    }

    // shortcut: in-process only; several API instances would need a database lock.
    private static readonly ConcurrentDictionary<(UserId, string), SemaphoreSlim> Running = new();

    private async Task<HealthImportResult> ImportOne(
        IHealthDataSource client, ActivitySourceConnection conn, DateOnly from, DateOnly to, HealthData what, IUnitOfWork uow, CancellationToken ct)
    {
        var token = await EnsureValidToken(conn, uow, ct);
        var end = to.AddDays(1);

        var steps = what.HasFlag(HealthData.Steps) ? await ImportSteps(client, conn.UserId, token, from, end, uow, ct) : 0;
        var sleep = what.HasFlag(HealthData.Sleep) ? await ImportSleep(client, conn.UserId, token, from, end, uow, ct) : 0;
        var heart = what.HasFlag(HealthData.Heart) ? await ImportHeart(client, conn.UserId, token, from, end, uow, ct) : 0;
        var body = what.HasFlag(HealthData.Body) ? await ImportBody(client, conn.UserId, token, from, end, uow, ct) : 0;
        var exercise = what.HasFlag(HealthData.Exercise) ? await ImportExercises(client, conn, uow, ct) : 0;
        var food = what.HasFlag(HealthData.Nutrition) ? await ImportNutrition(client, conn.UserId, token, from, end, uow, ct) : 0;

        // Fresh heart data means the watch just synced, so activities waiting for heart rate may have it now.
        if (what.HasFlag(HealthData.Heart))
        {
            var first = from > to.AddDays(-HeartRateBackfillDays) ? from : to.AddDays(-HeartRateBackfillDays);
            var recent = Enumerable.Range(0, to.DayNumber - first.DayNumber + 1).Select(first.AddDays).ToList();
            await StoreHeartRate(client, conn.UserId, token, recent, uow, ct);
            await BorrowHeartRate(client, conn, token, uow, ct);
        }

        logger.LogInformation("{Source} import {From}–{To} | User: {UserId} - Steps: {Steps} - Sleep: {Sleep} - Heart: {Heart} - Food days: {Food}",
            client.Name, from, to, conn.UserId, steps, sleep, heart, food);
        return new HealthImportResult(steps, sleep, heart, body, exercise, food);
    }

    /// <summary>
    /// Workouts are activities like any other source's: they go through the activity importer, which applies the person's
    /// inbox rules. Never fails the import: the source refusing the request only means no new workouts.
    /// </summary>
    private async Task<int> ImportExercises(IHealthDataSource client, ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        try
        {
            return await activities.CatchUp(sources.Named(client.Name), conn, uow, ct);
        }
        catch (HealthSourceApiException ex)
        {
            logger.LogWarning("{Source} workouts not imported | User: {UserId} - {Reason}", client.Name, conn.UserId, ex.Message);
            return 0;
        }
    }

    /// <summary>
    /// Food another app logged (MacroFactor → Health Connect → the source) goes in the food log as imported entries, the
    /// way a MacroFactor export does: per local day, replacing what an earlier import put there; a day with food logged in
    /// Bloom is left alone. Only while Nutrition is on (off = no background work), and never fails the import: without
    /// nutrition access (an older connection) there's just no food.
    /// </summary>
    private async Task<int> ImportNutrition(
        IHealthDataSource client, UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue || !user.Value.Preferences.NutritionModule) return 0;

        IReadOnlyList<NutritionRecord> records;
        try
        {
            // A day either side: the records' own offsets decide their local date.
            records = await client.GetNutrition(token, Midnight(from.AddDays(-1)), Midnight(end.AddDays(1)), ct);
        }
        catch (HealthSourceApiException ex)
        {
            logger.LogWarning("{Source} food not imported | User: {UserId} - {Reason}", client.Name, userId, ex.Message);
            return 0;
        }

        var repo = uow.Repo<IFoodDayRepository>();
        var days = 0;
        foreach (var day in records.GroupBy(r => DateOnly.FromDateTime(r.Time.DateTime)).Where(g => g.Key >= from && g.Key < end))
        {
            if (day.Key < NutritionInput.EarliestAllowedDate || day.Key > NutritionInput.LatestAllowedDate()) continue;
            var entries = day.OrderBy(r => r.Time).Take(FoodDay.MaxEntries).Select(ToImported).OfType<ImportedFoodEntry>().ToList();
            if (entries.Count == 0) continue;

            var existing = await repo.OnDate(userId, day.Key, ct);
            if (existing is { HasOwnEntries: true }) continue;
            // Unchanged since the last sync: leave the entries (and their ids) as they are.
            if (existing is not null && SameEntries(existing, entries)) continue;
            var foodDay = existing ?? FoodDay.Create(userId, day.Key);
            foodDay.ReplaceImported(entries);
            await repo.Save(foodDay);
            days++;
        }
        return days;
    }

    private static DateTimeOffset Midnight(DateOnly date) => new(date.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

    /// <summary>A record Bloom can't take (no energy, values out of range) is left out rather than failing its day.</summary>
    private static ImportedFoodEntry? ToImported(NutritionRecord r)
    {
        try
        {
            var name = string.IsNullOrWhiteSpace(r.Name) ? "Logged elsewhere" : r.Name.Trim();
            if (name.Length > FoodEntry.MaxNameLength) name = name[..FoodEntry.MaxNameLength];
            var nutrients = Nutrients.Create(r.Kcal, r.ProteinG ?? 0, r.CarbsG ?? 0, r.FatG ?? 0, r.FibreG,
                r.Other.Where(o => NutrientCatalog.IsOther(o.Key)).ToDictionary(o => o.Key, o => o.Value));
            return new ImportedFoodEntry(name, nutrients, r.Time.UtcDateTime, ServingName: r.ServingName, ServingCount: r.ServingCount);
        }
        catch (ArgumentException)
        {
            return null;
        }
    }

    private static bool SameEntries(FoodDay day, IReadOnlyList<ImportedFoodEntry> entries) =>
        day.Entries.Count == entries.Count
        && day.Entries.OrderBy(e => e.LoggedAt).Zip(entries.OrderBy(e => e.LoggedAt))
            .All(p => p.First.Name == p.Second.Name && p.First.LoggedAt == p.Second.LoggedAt && p.First.Nutrients.Kcal == p.Second.Nutrients.Kcal
               && p.First.Nutrients.ProteinG == p.Second.Nutrients.ProteinG && p.First.Nutrients.CarbsG == p.Second.Nutrients.CarbsG
               && p.First.Nutrients.FatG == p.Second.Nutrients.FatG);

    /// <summary>
    /// Stores every heart-rate sample of <paramref name="dates"/>, one record per UTC day,
    /// replacing a day that changed. Never fails the import: a problem here only means the heart-rate chart lacks those days.
    /// </summary>
    private async Task StoreHeartRate(IHealthDataSource client, UserId userId, string token, IReadOnlyList<DateOnly> dates, IUnitOfWork uow, CancellationToken ct)
    {
        try
        {
            var repo = uow.Repo<IHeartRateDayRepository>();
            var known = (await repo.BySourceAndDates(userId, client.Origin, dates, ct)).ToDictionary(d => d.Date);
            // A day is many pages: fetch four days at once, save them one by one (the unit of work isn't thread-safe).
            foreach (var chunk in dates.Chunk(4))
                foreach (var (date, samples) in await Task.WhenAll(chunk.Select(async date =>
                {
                    var start = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
                    return (date, HealthMapping.ToHeartRateSamples(start, await client.GetHeartRate(token, start, start.AddDays(1), ct)));
                })))
                {
                    if (samples is null) continue;
                    if (known.TryGetValue(date, out var existing))
                    {
                        if (existing.SampleCount == samples.Count && existing.Samples.OffsetsS[^1] == samples.OffsetsS[^1]) continue;
                        existing.Replace(samples);
                        await repo.Save(existing);
                    }
                    else await repo.Save(HeartRateDay.Create(userId, date, client.Origin, samples));
                    await uow.Do(ct);
                }
        }
        catch (HealthSourceApiException ex)
        {
            logger.LogWarning("Heart-rate samples not stored | User: {UserId} - {Reason}", userId, ex.Message);
        }
    }

    /// <summary>Never fails the import: a problem here only means activities keep waiting for heart rate.</summary>
    private async Task BorrowHeartRate(IHealthDataSource client, ActivitySourceConnection conn, string token, IUnitOfWork uow, CancellationToken ct)
    {
        try
        {
            await substituteHeartRate.Run(conn.UserId, uow, ct);
        }
        catch (HealthSourceApiException ex)
        {
            logger.LogWarning("Heart rate for activities not fetched | User: {UserId} - {Reason}", conn.UserId, ex.Message);
        }
    }

    /// <summary>Removes one sleep after the source reports it deleted. Returns whether there was one.</summary>
    public static async Task<bool> RemoveSleep(HealthDataSource origin, UserId userId, string recordId, IUnitOfWork uow, CancellationToken ct)
    {
        var repo = uow.Repo<ISleepSessionRepository>();
        var existing = await repo.BySourceAndExternalId(userId, origin, HealthMapping.SleepId(recordId), ct);
        if (existing is null) return false;
        await repo.Remove(existing);
        return true;
    }

    private static async Task<int> ImportSteps(IHealthDataSource client, UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        var days = await client.GetDailySteps(token, from, end, ct);
        var repo = uow.Repo<IDailyActivityRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, client.Origin, [.. days.Select(d => HealthMapping.StepsId(d.Date))], ct))
            .ToDictionary(a => a.ExternalId);
        var count = 0;
        foreach (var day in days.Where(d => d.Steps > 0 && d.Steps <= int.MaxValue))
        {
            var id = HealthMapping.StepsId(day.Date);
            if (known.TryGetValue(id, out var existing))
            {
                if (existing.Steps == day.Steps) continue;
                existing.Update((int)day.Steps, null, null, null, null);
                await repo.Save(existing);
            }
            else
            {
                var created = DailyActivity.Create(userId, day.Date, client.Origin, id, steps: (int)day.Steps);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }

    private async Task<int> ImportSleep(IHealthDataSource client, UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        // Sleeps are found by when they ended; a night that ends early on `from` started the evening before.
        var records = await client.GetSleep(token,
            new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(-14),
            new DateTimeOffset(end.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(14), ct);
        var mapped = records.Select(HealthMapping.ToSleep).OfType<MappedSleep>().ToList();
        var repo = uow.Repo<ISleepSessionRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, client.Origin, [.. mapped.Select(m => m.ExternalId)], ct)).ToDictionary(s => s.ExternalId);
        var count = 0;
        foreach (var m in mapped)
        {
            try
            {
                if (known.TryGetValue(m.ExternalId, out var existing))
                {
                    existing.Update(m.StartUtc, m.EndUtc, m.UtcOffsetMinutes, m.AsleepMin, m.AwakeMin, m.LightMin, m.DeepMin, m.RemMin, stages: m.Stages);
                    await repo.Save(existing);
                }
                else
                {
                    var created = SleepSession.Create(userId, client.Origin, m.ExternalId, m.StartUtc, m.EndUtc, m.UtcOffsetMinutes,
                        m.AsleepMin, m.AwakeMin, m.LightMin, m.DeepMin, m.RemMin, stages: m.Stages);
                    known[m.ExternalId] = created;
                    await repo.Save(created);
                }
                count++;
            }
            catch (ArgumentException ex)
            {
                logger.LogWarning("Skipping {Source} sleep {ExternalId}: {Reason}", client.Name, m.ExternalId, ex.Message);
            }
        }
        return count;
    }

    private async Task<int> ImportHeart(IHealthDataSource client, UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        var days = HealthMapping.HeartDaysFull(
            await client.GetDailyRestingHeartRate(token, from, end, ct),
            await client.GetDailyHrv(token, from, end, ct),
            await Extra(() => client.GetDailyOxygenSaturation(token, from, end, ct), "oxygen saturation"),
            await Extra(() => client.GetDailyRespiratoryRate(token, from, end, ct), "respiratory rate"),
            await Extra(() => client.GetDailyVo2Max(token, from, end, ct), "VO2 max"));
        var repo = uow.Repo<IHeartMetricsRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, client.Origin, [.. days.Select(d => HealthMapping.HeartId(d.Date))], ct))
            .ToDictionary(h => h.ExternalId);
        var count = 0;
        static decimal? R(decimal? v, int d) => v is { } x ? Math.Round(x, d) : null;
        foreach (var (date, rhr, hrv, spO2, resp, vo2) in days)
        {
            var id = HealthMapping.HeartId(date);
            if (known.TryGetValue(id, out var existing))
            {
                if (existing.RestingHr == rhr && existing.HrvRmssdMs == R(hrv, 1) && existing.SpO2Pct == R(spO2, 1)
                    && existing.RespiratoryRate == R(resp, 1) && existing.Vo2Max == R(vo2, 1)) continue;
                existing.Update(rhr, hrv, spO2, resp, existing.SkinTempDeltaC, vo2);
                await repo.Save(existing);
            }
            else
            {
                var created = HeartMetrics.Create(userId, date, client.Origin, id, restingHr: rhr, hrvRmssdMs: hrv, spO2Pct: spO2, respiratoryRate: resp, vo2Max: vo2);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }

    /// <summary>The optional daily types: one that fails (or that the source doesn't answer as expected) only leaves its numbers out.</summary>
    private async Task<IReadOnlyList<DailyHealthValue>> Extra(Func<Task<IReadOnlyList<DailyHealthValue>>> fetch, string what)
    {
        try
        {
            return await fetch();
        }
        catch (HealthSourceApiException ex)
        {
            logger.LogWarning("Health metric {What} not imported: {Reason}", what, ex.Message);
            return [];
        }
    }

    /// <summary>
    /// Weigh-ins and body fat into the body log, one entry per local day. A day you logged yourself (or that another import wrote) is never
    /// changed; a day this source wrote earlier is updated. The latest day becomes your current weight, as when you log it by hand.
    /// </summary>
    private async Task<int> ImportBody(IHealthDataSource client, UserId userId, string token, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        IReadOnlyList<WeightSample> weights;
        IReadOnlyList<BodyFatSample> fat = [];
        try
        {
            var start = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(-14);
            var stop = new DateTimeOffset(end.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).AddHours(14);
            weights = await client.GetWeights(token, start, stop, ct);
            if (weights.Count > 0) fat = await client.GetBodyFat(token, start, stop, ct);
        }
        catch (HealthSourceApiException ex)
        {
            logger.LogWarning("{Source} weight not imported: {Reason}", client.Name, ex.Message);
            return 0;
        }

        var wanted = HealthMapping.BodyDays(weights, fat).Where(d => d.Date >= from && d.Date < end).ToList();
        if (wanted.Count == 0) return 0;

        var repo = uow.Repo<IBodyMeasurementRepository>();
        var days = (await repo.ForUser(userId, ct: ct)).ToDictionary(m => m.Date);
        var saved = new HashSet<DateOnly>();
        foreach (var (date, kg, pct) in wanted)
        {
            if (days.TryGetValue(date, out var existing))
            {
                if (existing.Source != client.Origin.BodyOrigin()) continue;
                if (existing.WeightKg == Math.Round(kg, 2) && (pct is null || existing.BodyFatPct == Math.Round(pct.Value, 1))) continue;
                existing.Update(kg, pct);
                await repo.Save(existing);
            }
            else
            {
                var created = BodyMeasurement.Create(userId, date, kg, pct, client.Origin.BodyOrigin());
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
