using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <summary>
/// Upserts what a source or an export file delivered as health records of <c>origin</c>. Idempotent on the external
/// id; callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
internal static class HealthRecordStore
{
    public static async Task<int> Steps(HealthDataSource origin, UserId userId, IReadOnlyList<StepsDay> days, IUnitOfWork uow, CancellationToken ct)
    {
        var repo = uow.Repo<IDailyActivityRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, origin, [.. days.Select(d => HealthMapping.StepsId(d.Date))], ct))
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
                var created = DailyActivity.Create(userId, day.Date, origin, id, steps: (int)day.Steps);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }

    public static async Task<int> Sleep(HealthDataSource origin, UserId userId, IReadOnlyList<SleepRecord> records, IUnitOfWork uow, ILogger logger, CancellationToken ct)
    {
        var mapped = records.Select(HealthMapping.ToSleep).OfType<MappedSleep>().ToList();
        var repo = uow.Repo<ISleepSessionRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, origin, [.. mapped.Select(m => m.ExternalId)], ct)).ToDictionary(s => s.ExternalId);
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
                    var created = SleepSession.Create(userId, origin, m.ExternalId, m.StartUtc, m.EndUtc, m.UtcOffsetMinutes,
                        m.AsleepMin, m.AwakeMin, m.LightMin, m.DeepMin, m.RemMin, stages: m.Stages);
                    known[m.ExternalId] = created;
                    await repo.Save(created);
                }
                count++;
            }
            catch (ArgumentException ex)
            {
                logger.LogWarning("Skipping {Source} sleep {ExternalId}: {Reason}", origin, m.ExternalId, ex.Message);
            }
        }
        return count;
    }

    public static async Task<int> Heart(HealthDataSource origin, UserId userId, IReadOnlyList<HealthMapping.HeartDay> days, IUnitOfWork uow, CancellationToken ct)
    {
        var repo = uow.Repo<IHeartMetricsRepository>();
        var known = (await repo.BySourceAndExternalIds(userId, origin, [.. days.Select(d => HealthMapping.HeartId(d.Date))], ct))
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
                var created = HeartMetrics.Create(userId, date, origin, id, restingHr: rhr, hrvRmssdMs: hrv, spO2Pct: spO2, respiratoryRate: resp, vo2Max: vo2);
                known[id] = created;
                await repo.Save(created);
            }
            count++;
        }
        return count;
    }

    /// <summary>A day you logged yourself, or that another import wrote, is never changed.</summary>
    public static async Task<int> Body(HealthDataSource origin, UserId userId, IReadOnlyList<(DateOnly Date, decimal WeightKg, decimal? BodyFatPct)> wanted, IUnitOfWork uow, CancellationToken ct)
    {
        if (wanted.Count == 0) return 0;

        var repo = uow.Repo<IBodyMeasurementRepository>();
        var days = (await repo.ForUser(userId, ct: ct)).ToDictionary(m => m.Date);
        var saved = new HashSet<DateOnly>();
        foreach (var (date, kg, pct) in wanted)
        {
            if (days.TryGetValue(date, out var existing))
            {
                if (existing.Source != origin.BodyOrigin()) continue;
                if (existing.WeightKg == Math.Round(kg, 2) && (pct is null || existing.BodyFatPct == Math.Round(pct.Value, 1))) continue;
                existing.Update(kg, pct);
                await repo.Save(existing);
            }
            else
            {
                var created = BodyMeasurement.Create(userId, date, kg, pct, origin.BodyOrigin());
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
