using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;

namespace Bloom.Application.Health;

/// <param name="Minute">Minutes after local midnight where the five-minute slot starts.</param>
/// <param name="Bpm">The average of the slot's readings.</param>
public sealed record HeartRateSlot(int Minute, int Bpm);

/// <param name="TimeZone">IANA zone ("Europe/Brussels") whose midnight-to-midnight is the day; UTC when unknown.</param>
/// <param name="Detail">Also return every reading (thousands of numbers), for a chart you can zoom into.</param>
public sealed record GetHeartRateDayInput(DateOnly Date, string? TimeZone = null, bool Detail = false);

/// <summary>Slots is empty when the day has no readings; then the average, lowest and highest are null.</summary>
/// <param name="Minutes">How long the day is: 1440, or 1380 / 1500 on the days the clocks change.</param>
/// <param name="Detail">One value per five seconds from local midnight, as close together as a watch measures; null where there is no
/// reading. Null altogether unless asked for.</param>
public sealed record GetHeartRateDayOutput(DateOnly Date, int Minutes, IReadOnlyList<HeartRateSlot> Slots, decimal? AvgBpm, int? MinBpm, int? MaxBpm,
    IReadOnlyList<int?>? Detail);

/// <summary>
/// The readings of one local calendar day (midnight to midnight on your clock) from the preferred source, averaged per
/// five minutes so a chart can draw them. Samples are stored per UTC day, so a local day spans two of them.
/// </summary>
public class GetHeartRateDay(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetHeartRateDayInput, GetHeartRateDayOutput>
{
    private const int SlotSeconds = 5 * 60;
    private const int DetailSeconds = 5;

    public async Task<GetHeartRateDayOutput> Execute(GetHeartRateDayInput input, CancellationToken ct = default)
    {
        var zone = LocalDays.Zone(input.TimeZone);
        var start = LocalDays.StartUtc(input.Date, zone);
        var end = LocalDays.StartUtc(input.Date.AddDays(1), zone);
        var minutes = (int)Math.Round((end - start).TotalMinutes);

        var repo = uow.Repo<IHeartRateDayRepository>();
        var days = new List<HeartRateDay>();
        for (var d = DateOnly.FromDateTime(start); d <= DateOnly.FromDateTime(end); d = d.AddDays(1))
            days.AddRange(await repo.OnDate(currentUser.UserId, d, ct));
        if (days.Count == 0) return new GetHeartRateDayOutput(input.Date, minutes, [], null, null, null, null);

        // One source for the whole day, so two watches never interleave.
        var source = days.MinBy(d => HealthSourcePriority.Rank(d.Source))!.Source;
        var samples = days
            .Where(d => d.Source == source)
            .SelectMany(d => d.Samples.OffsetsS.Zip(d.Samples.Bpm, (s, bpm) =>
                (Seconds: (d.Date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddSeconds(s) - start).TotalSeconds, Bpm: bpm)))
            .Where(s => s.Seconds >= 0 && s.Seconds < minutes * 60)
            .ToList();
        if (samples.Count == 0) return new GetHeartRateDayOutput(input.Date, minutes, [], null, null, null, null);

        var slots = samples
            .GroupBy(s => (int)(s.Seconds / SlotSeconds))
            .OrderBy(g => g.Key)
            .Select(g => new HeartRateSlot(g.Key * SlotSeconds / 60, (int)Math.Round(g.Average(s => s.Bpm))))
            .ToList();
        return new GetHeartRateDayOutput(input.Date, minutes, slots,
            Math.Round((decimal)samples.Average(s => s.Bpm), 1), samples.Min(s => s.Bpm), samples.Max(s => s.Bpm),
            input.Detail ? EveryReading(samples, minutes) : null);
    }

    private static int?[] EveryReading(IReadOnlyList<(double Seconds, int Bpm)> samples, int minutes)
    {
        var detail = new int?[minutes * 60 / DetailSeconds];
        foreach (var g in samples.GroupBy(s => (int)(s.Seconds / DetailSeconds)))
            detail[g.Key] = (int)Math.Round(g.Average(s => s.Bpm));
        return detail;
    }
}
