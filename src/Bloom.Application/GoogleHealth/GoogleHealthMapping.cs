using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.GoogleHealth;

/// <summary>Which kinds of data an import covers.</summary>
[Flags]
public enum GoogleHealthData
{
    None = 0,
    Steps = 1,
    Sleep = 2,
    /// <summary>Resting heart rate and HRV: one record per day, so always fetched together.</summary>
    Heart = 4,
    /// <summary>Weigh-ins and body fat, into the body log.</summary>
    Body = 8,
    /// <summary>Workouts, into the activity inbox.</summary>
    Exercise = 16,
    All = Steps | Sleep | Heart | Body | Exercise,
}

/// <summary>A sleep in Bloom's terms, ready for <c>SleepSession.Create</c>.</summary>
public sealed record MappedSleep(
    string ExternalId, DateTime StartUtc, DateTime EndUtc, int UtcOffsetMinutes,
    int AsleepMin, int? AwakeMin, int? LightMin, int? DeepMin, int? RemMin);

/// <summary>Turns Google Health records into Bloom's source-agnostic health data. Pure, so it is tested with fixtures.</summary>
public static class GoogleHealthMapping
{
    /// <summary>Steps and heart metrics are one record per day, so the day is the import key.</summary>
    public static string StepsId(DateOnly date) => $"steps:{date:yyyy-MM-dd}";
    public static string HeartId(DateOnly date) => $"heart:{date:yyyy-MM-dd}";
    public static string SleepId(string recordId) => $"sleep:{recordId}";

    /// <summary>The data a webhook notification's data type touches; unknown types touch nothing.</summary>
    public static GoogleHealthData DataOf(string dataType) => dataType.Trim().ToLowerInvariant() switch
    {
        "steps" => GoogleHealthData.Steps,
        "sleep" => GoogleHealthData.Sleep,
        "daily-resting-heart-rate" or "daily_resting_heart_rate"
            or "daily-heart-rate-variability" or "daily_heart_rate_variability"
            or "daily-oxygen-saturation" or "daily_oxygen_saturation"
            or "daily-respiratory-rate" or "daily_respiratory_rate"
            or "daily-vo2-max" or "daily_vo2_max" => GoogleHealthData.Heart,
        "weight" or "body-fat" or "body_fat" => GoogleHealthData.Body,
        "exercise" => GoogleHealthData.Exercise,
        _ => GoogleHealthData.None,
    };

    /// <summary>A day's samples as the domain stores them (seconds after <paramref name="dayStart"/>); null when there are none. Two samples in the same second keep the later.</summary>
    public static HeartRateSamples? ToHeartRateSamples(DateTimeOffset dayStart, IReadOnlyList<GoogleHeartRateSample> samples)
    {
        var bySecond = samples
            .Select(s => (Offset: (int)Math.Floor((s.Time - dayStart).TotalSeconds), s.Bpm))
            .Where(s => s.Offset is >= 0 and < 86_400 && s.Bpm is >= 1 and <= 300)
            .GroupBy(s => s.Offset)
            .OrderBy(g => g.Key)
            .ToList();
        return bySecond.Count == 0 ? null : HeartRateSamples.Create([.. bySecond.Select(g => g.Key)], [.. bySecond.Select(g => g.Last().Bpm)]);
    }

    /// <summary>A sample counts for a track point when it is at most this close in time.</summary>
    public static readonly TimeSpan HeartRateTolerance = TimeSpan.FromSeconds(20);
    /// <summary>Heart rate is borrowed only when at least this share of the track has a sample, so a patchy watch doesn't invent a number.</summary>
    public const double MinHeartRateCoverage = 0.5;

    /// <summary>
    /// Lines heart-rate samples up with a track's resampled points: each point takes the nearest sample within
    /// <see cref="HeartRateTolerance"/> (null where there is none). Null when too little of the track is covered.
    /// </summary>
    public static int?[]? AlignHeartRate(RouteStreams streams, DateTime trackStartUtc, IReadOnlyList<GoogleHeartRateSample> samples)
    {
        if (streams.TimeS is not { } times || samples.Count == 0) return null;
        var start = new DateTimeOffset(DateTime.SpecifyKind(trackStartUtc, DateTimeKind.Utc));
        var sorted = samples.OrderBy(s => s.Time).ToList();
        var result = new int?[streams.Count];
        var covered = 0;
        var j = 0;
        for (var i = 0; i < result.Length; i++)
        {
            if (times[i] is not { } t) continue;
            var at = start.AddSeconds(t);
            while (j + 1 < sorted.Count && sorted[j + 1].Time <= at) j++;
            var best = sorted[j];
            if (j + 1 < sorted.Count && (sorted[j + 1].Time - at).Duration() < (best.Time - at).Duration()) best = sorted[j + 1];
            if ((best.Time - at).Duration() > HeartRateTolerance) continue;
            result[i] = best.Bpm;
            covered++;
        }
        return covered >= result.Length * MinHeartRateCoverage ? result : null;
    }

    /// <summary>
    /// Stage minutes summed per kind. LIGHT, DEEP and REM count as asleep; ASLEEP and RESTLESS (the "classic" sleep
    /// type without stages) count as asleep only; AWAKE is awake. No stages at all: the whole session is asleep.
    /// Returns null for a record Bloom can't store (ends before it starts, or longer than a day).
    /// </summary>
    public static MappedSleep? ToSleep(GoogleSleepRecord r)
    {
        var length = r.End - r.Start;
        if (length <= TimeSpan.Zero || length > TimeSpan.FromHours(24)) return null;

        int Minutes(params string[] types) => (int)Math.Round(r.Stages
            .Where(s => types.Contains(s.Type, StringComparer.OrdinalIgnoreCase) && s.End > s.Start)
            .Sum(s => (s.End - s.Start).TotalMinutes));

        var light = Minutes("LIGHT");
        var deep = Minutes("DEEP");
        var rem = Minutes("REM");
        var awake = Minutes("AWAKE");
        var other = Minutes("ASLEEP", "RESTLESS");
        var staged = r.Stages.Any(s => s.Type.ToUpperInvariant() is "LIGHT" or "DEEP" or "REM");

        var total = (int)Math.Floor(length.TotalMinutes);
        var asleep = r.Stages.Count == 0 ? total : Math.Min(total, light + deep + rem + other);

        return new MappedSleep(
            SleepId(r.Id),
            r.Start.UtcDateTime,
            r.End.UtcDateTime,
            (int)Math.Round(r.End.Offset.TotalMinutes),
            asleep,
            r.Stages.Count == 0 ? null : awake,
            staged ? light : null,
            staged ? deep : null,
            staged ? rem : null);
    }

    /// <summary>One day's heart and recovery numbers from Google; any of them may be missing.</summary>
    public sealed record HeartDay(DateOnly Date, int? RestingHr, decimal? Hrv, decimal? SpO2, decimal? Respiratory, decimal? Vo2Max);

    /// <summary>Everything daily joined per day; a day with any one of them still counts.</summary>
    public static IReadOnlyList<HeartDay> HeartDaysFull(
        IEnumerable<GoogleDailyValue> restingHr, IEnumerable<GoogleDailyValue> hrv,
        IEnumerable<GoogleDailyValue> spO2, IEnumerable<GoogleDailyValue> respiratory, IEnumerable<GoogleDailyValue> vo2Max)
    {
        static Dictionary<DateOnly, decimal> Last(IEnumerable<GoogleDailyValue> v) => v.Where(x => x.Value > 0).GroupBy(x => x.Date).ToDictionary(g => g.Key, g => g.Last().Value);
        var rhr = Last(restingHr);
        var h = Last(hrv);
        var o = Last(spO2);
        var r = Last(respiratory);
        var v2 = Last(vo2Max);
        decimal? Get(Dictionary<DateOnly, decimal> d, DateOnly k) => d.TryGetValue(k, out var x) ? x : null;
        return [.. rhr.Keys.Union(h.Keys).Union(o.Keys).Union(r.Keys).Union(v2.Keys).Order()
            .Select(d => new HeartDay(d, Get(rhr, d) is { } b ? (int)Math.Round(b) : null, Get(h, d), Get(o, d), Get(r, d), Get(v2, d)))];
    }

    /// <summary>
    /// One body log entry per local day from Google's weigh-ins (the day's last one wins) and body fat readings (the day's last one).
    /// A day with body fat but no weigh-in has no entry: the body log needs a weight. Weights outside what the body log accepts are left out.
    /// </summary>
    public static IReadOnlyList<(DateOnly Date, decimal WeightKg, decimal? BodyFatPct)> BodyDays(
        IEnumerable<GoogleWeightSample> weights, IEnumerable<GoogleBodyFatSample> bodyFat)
    {
        var fat = bodyFat.OrderBy(b => b.Time).GroupBy(b => DateOnly.FromDateTime(b.Time.DateTime)).ToDictionary(g => g.Key, g => g.Last().Percent);
        return [.. weights.OrderBy(w => w.Time).GroupBy(w => DateOnly.FromDateTime(w.Time.DateTime))
            .Select(g => (Date: g.Key, Kg: g.Last().Kg))
            .Where(d => Bloom.Domain.Body.BodyMeasurement.IsValidWeight(d.Kg))
            .Select(d => (d.Date, d.Kg, fat.TryGetValue(d.Date, out var pct) && Bloom.Domain.Body.BodyMeasurement.IsValidBodyFat(pct) ? (decimal?)pct : null))];
    }

    /// <summary>Resting HR and HRV joined per day; a day with only one of them still counts.</summary>
    public static IReadOnlyList<(DateOnly Date, int? RestingHr, decimal? Hrv)> HeartDays(
        IEnumerable<GoogleDailyValue> restingHr, IEnumerable<GoogleDailyValue> hrv)
    {
        var rhr = restingHr.Where(v => v.Value > 0).GroupBy(v => v.Date).ToDictionary(g => g.Key, g => (int?)(int)Math.Round(g.Last().Value));
        var h = hrv.Where(v => v.Value > 0).GroupBy(v => v.Date).ToDictionary(g => g.Key, g => (decimal?)g.Last().Value);
        return [.. rhr.Keys.Union(h.Keys).Order().Select(d => (d, rhr.GetValueOrDefault(d), h.GetValueOrDefault(d)))];
    }
}
