using Bloom.Application.Contracts.Ports;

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
    All = Steps | Sleep | Heart,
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
            or "daily-heart-rate-variability" or "daily_heart_rate_variability" => GoogleHealthData.Heart,
        _ => GoogleHealthData.None,
    };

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

    /// <summary>Resting HR and HRV joined per day; a day with only one of them still counts.</summary>
    public static IReadOnlyList<(DateOnly Date, int? RestingHr, decimal? Hrv)> HeartDays(
        IEnumerable<GoogleDailyValue> restingHr, IEnumerable<GoogleDailyValue> hrv)
    {
        var rhr = restingHr.Where(v => v.Value > 0).GroupBy(v => v.Date).ToDictionary(g => g.Key, g => (int?)(int)Math.Round(g.Last().Value));
        var h = hrv.Where(v => v.Value > 0).GroupBy(v => v.Date).ToDictionary(g => g.Key, g => (decimal?)g.Last().Value);
        return [.. rhr.Keys.Union(h.Keys).Order().Select(d => (d, rhr.GetValueOrDefault(d), h.GetValueOrDefault(d)))];
    }
}
