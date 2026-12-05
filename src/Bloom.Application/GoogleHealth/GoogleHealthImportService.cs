using Bloom.Application.Contracts.Ports;
using Bloom.Domain.GoogleHealth;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

/// <param name="Steps">Days of steps created or updated.</param>
/// <param name="Sleep">Sleeps created or updated.</param>
/// <param name="Heart">Days of heart metrics created or updated.</param>
public sealed record GoogleHealthImportResult(int Steps, int Sleep, int Heart)
{
    public static readonly GoogleHealthImportResult None = new(0, 0, 0);
    public GoogleHealthImportResult Plus(GoogleHealthImportResult o) => new(Steps + o.Steps, Sleep + o.Sleep, Heart + o.Heart);
}

/// <summary>
/// Fetches a date range from Google Health and upserts it as health records with source GoogleHealth.
/// Idempotent: every record has a stable external id, so importing a range twice updates instead of duplicating.
/// Callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
public class GoogleHealthImportService(IGoogleHealthClient client, ILogger<GoogleHealthImportService> logger)
{
    /// <summary>How far back a new connection is filled in.</summary>
    public const int BackfillDays = 90;
    /// <summary>A sync re-reads this many days before the last one, because watches upload late and Google recomputes daily values.</summary>
    public const int OverlapDays = 3;

    private const HealthDataSource Source = HealthDataSource.GoogleHealth;

    /// <summary>A usable access token, refreshed (and saved) when it has expired.</summary>
    public async Task<string> EnsureValidToken(GoogleHealthConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        if (!conn.IsExpired(DateTime.UtcNow)) return conn.AccessToken;

        logger.LogInformation("Refreshing Google Health token for user {UserId}", conn.UserId);
        var refreshed = await client.TryRefreshToken(conn.RefreshToken, ct)
            ?? throw new GoogleHealthReconnectRequiredException("Google Health no longer accepts Bloom's access. Connect it again in Profile → Connected apps.");

        conn.UpdateTokens(refreshed.AccessToken, refreshed.RefreshToken, refreshed.ExpiresAt);
        await uow.Repo<IGoogleHealthConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return conn.AccessToken;
    }

    /// <summary>Imports local dates [from, to] (inclusive) of the requested kinds.</summary>
    public async Task<GoogleHealthImportResult> Import(
        GoogleHealthConnection conn, DateOnly from, DateOnly to, GoogleHealthData what, IUnitOfWork uow, CancellationToken ct)
    {
        if (what == GoogleHealthData.None || to < from) return GoogleHealthImportResult.None;
        var token = await EnsureValidToken(conn, uow, ct);
        var end = to.AddDays(1);

        var steps = what.HasFlag(GoogleHealthData.Steps) ? await ImportSteps(conn.UserId, token, from, end, uow, ct) : 0;
        var sleep = what.HasFlag(GoogleHealthData.Sleep) ? await ImportSleep(conn.UserId, token, from, end, uow, ct) : 0;
        var heart = what.HasFlag(GoogleHealthData.Heart) ? await ImportHeart(conn.UserId, token, from, end, uow, ct) : 0;

        logger.LogInformation("Google Health import {From}–{To} | User: {UserId} - Steps: {Steps} - Sleep: {Sleep} - Heart: {Heart}",
            from, to, conn.UserId, steps, sleep, heart);
        return new GoogleHealthImportResult(steps, sleep, heart);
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
        var days = GoogleHealthMapping.HeartDays(
            await client.GetDailyRestingHeartRate(token, from, end, ct),
            await client.GetDailyHrv(token, from, end, ct));
        var repo = uow.Repo<IHeartMetricsRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, Source, [.. days.Select(d => GoogleHealthMapping.HeartId(d.Date))], ct))
            .ToDictionary(h => h.ExternalId);
        var count = 0;
        foreach (var (date, rhr, hrv) in days)
        {
            var id = GoogleHealthMapping.HeartId(date);
            if (known.TryGetValue(id, out var existing))
            {
                if (existing.RestingHr == rhr && existing.HrvRmssdMs == (hrv is { } v ? Math.Round(v, 1) : null)) continue;
                existing.Update(rhr, hrv, null, null, null);
                await repo.Save(existing);
            }
            else
            {
                var created = HeartMetrics.Create(userId, date, Source, id, restingHr: rhr, hrvRmssdMs: hrv);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }
}
