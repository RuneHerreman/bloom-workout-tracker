using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Health;

public sealed record DailyActivityData(DateOnly Date, string Source, int? Steps, decimal? ActiveKcal, decimal? DistanceM, int? Floors, int? ActiveMinutes);

/// <param name="Date">Local date of waking up.</param>
/// <param name="Bedtime">Local time of day the session started, in the offset recorded when waking up.</param>
/// <param name="WakeTime">Local time of day the session ended.</param>
public sealed record SleepSessionData(
    DateOnly Date, string Source, DateTime StartUtc, DateTime EndUtc, int UtcOffsetMinutes,
    int AsleepMin, int? AwakeMin, int? LightMin, int? DeepMin, int? RemMin, decimal? EfficiencyPct, int? Score,
    TimeOnly Bedtime, TimeOnly WakeTime);

public sealed record HeartMetricsData(DateOnly Date, string Source, int? RestingHr, decimal? HrvRmssdMs, decimal? SpO2Pct, decimal? RespiratoryRate, decimal? SkinTempDeltaC, decimal? Vo2Max = null);

/// <summary>One day's heart rate (UTC day) from the preferred source: the average, lowest and highest of its samples.</summary>
public sealed record HeartRateDayData(DateOnly Date, string Source, int SampleCount, decimal AvgBpm, int MinBpm, int MaxBpm);

/// <param name="From">First date (inclusive).</param>
/// <param name="To">Last date (inclusive).</param>
public sealed record GetHealthDataInput(DateOnly From, DateOnly To);

/// <summary>One record per day (sleep: every session of the winning source per wake date), oldest first.</summary>
public sealed record GetHealthDataOutput(IReadOnlyList<DailyActivityData> Activity, IReadOnlyList<SleepSessionData> Sleep, IReadOnlyList<HeartMetricsData> Heart, IReadOnlyList<HeartRateDayData> HeartRate);

/// <summary>
/// The user's steps, sleep and heart metrics for a date range, for the health view. When several sources report the
/// same day, the one <see cref="HealthSourcePriority"/> prefers is returned (the others stay stored).
/// </summary>
public class GetHealthData(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetHealthDataInput, GetHealthDataOutput>
{
    /// <summary>A bit over five years: the longest Insights period plus room for averages.</summary>
    public const int MaxDays = 2000;

    public async Task<GetHealthDataOutput> Execute(GetHealthDataInput input, CancellationToken ct = default)
    {
        if (input.To < input.From)
            throw new InvalidHealthRecordException("'to' must be on or after 'from'.");
        if (input.To.DayNumber - input.From.DayNumber > MaxDays)
            throw new InvalidHealthRecordException($"A range can span at most {MaxDays} days.");

        var userId = currentUser.UserId;
        var activity = await uow.Repo<IDailyActivityRepository>().ForUser(userId, input.From, input.To, ct);
        var sleep = await uow.Repo<ISleepSessionRepository>().ForUser(userId, input.From, input.To, ct);
        var heart = await uow.Repo<IHeartMetricsRepository>().ForUser(userId, input.From, input.To, ct);

        var samples = await uow.Repo<IHeartRateDayRepository>().Summaries(userId, input.From, input.To, ct);
        var heartRate = samples
            .GroupBy(s => s.Date)
            .OrderBy(g => g.Key)
            .Select(g => g.OrderBy(s => HealthSourcePriority.Rank(s.Source)).ThenByDescending(s => s.UpdatedAt).First())
            .Select(s => new HeartRateDayData(s.Date, s.Source.ToString(), s.SampleCount, s.AvgBpm, s.MinBpm, s.MaxBpm))
            .ToList();

        return new GetHealthDataOutput(
            [.. HealthSourcePriority.PreferredPerDay(activity).Select(a =>
                new DailyActivityData(a.Date, a.Source.ToString(), a.Steps, a.ActiveKcal, a.DistanceM, a.Floors, a.ActiveMinutes))],
            [.. HealthSourcePriority.PreferredSleepPerDay(sleep).Select(s =>
                new SleepSessionData(s.Date, s.Source.ToString(), s.StartUtc, s.EndUtc, s.UtcOffsetMinutes,
                    s.AsleepMin, s.AwakeMin, s.LightMin, s.DeepMin, s.RemMin, s.EfficiencyPct, s.Score,
                    TimeOnly.FromDateTime(s.StartUtc.AddMinutes(s.UtcOffsetMinutes)), TimeOnly.FromDateTime(s.EndUtc.AddMinutes(s.UtcOffsetMinutes))))],
            [.. HealthSourcePriority.PreferredPerDay(heart).Select(h =>
                new HeartMetricsData(h.Date, h.Source.ToString(), h.RestingHr, h.HrvRmssdMs, h.SpO2Pct, h.RespiratoryRate, h.SkinTempDeltaC, h.Vo2Max))],
            heartRate);
    }
}
