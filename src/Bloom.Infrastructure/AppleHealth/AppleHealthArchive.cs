using System.Globalization;
using System.IO.Compression;
using System.Xml;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;

namespace Bloom.Infrastructure.AppleHealth;

/// <summary>
/// The iPhone Health app's <c>export.zip</c>. <c>export.xml</c> can be gigabytes, so it is read as a stream and only
/// per-day totals and sleep samples are kept. Apple measures HRV as SDNN, not the RMSSD Bloom compares against, so
/// HRV is left out.
/// </summary>
public sealed class AppleHealthArchive : IHealthArchive
{
    public string Name => "apple-health";
    public string DisplayName => "Apple Health";
    public HealthDataSource Origin => HealthDataSource.AppleHealth;

    private static readonly TimeSpan SleepGap = TimeSpan.FromHours(1);

    private sealed record Sample(string Source, bool Watch, string Type, DateTimeOffset Start, DateTimeOffset End);

    public async Task<HealthArchive?> Read(Stream zip, TimeZoneInfo zone, CancellationToken ct = default)
    {
        try
        {
            using var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);
            var entry = archive.Entries.FirstOrDefault(e =>
                e.FullName.StartsWith("apple_health_export/", StringComparison.OrdinalIgnoreCase)
                && e.Name.EndsWith(".xml", StringComparison.OrdinalIgnoreCase)
                && !e.Name.Contains("cda", StringComparison.OrdinalIgnoreCase));
            if (entry is null) return null;
            await using var xml = entry.Open();
            return await Parse(xml, ct);
        }
        catch (Exception ex) when (ex is InvalidDataException or XmlException)
        {
            throw new InvalidHealthRecordException("The file is damaged or not a complete zip.");
        }
    }

    private static async Task<HealthArchive> Parse(Stream xml, CancellationToken ct)
    {
        var settings = new XmlReaderSettings { Async = true, DtdProcessing = DtdProcessing.Ignore, XmlResolver = null };
        using var reader = XmlReader.Create(xml, settings);

        var steps = new Dictionary<(DateOnly Date, string Source, bool Watch), double>();
        var sleep = new List<Sample>();
        var resting = new List<DailyHealthValue>();
        var weights = new List<WeightSample>();
        var fat = new List<BodyFatSample>();
        var breathing = new List<DailyHealthValue>();

        var seen = 0;
        while (await reader.ReadAsync())
        {
            if (reader.NodeType != XmlNodeType.Element || reader.Name != "Record") continue;
            if (++seen % 10_000 == 0) ct.ThrowIfCancellationRequested();

            var type = reader.GetAttribute("type");
            if (type is not ("HKQuantityTypeIdentifierStepCount" or "HKCategoryTypeIdentifierSleepAnalysis"
                or "HKQuantityTypeIdentifierRestingHeartRate" or "HKQuantityTypeIdentifierBodyMass"
                or "HKQuantityTypeIdentifierBodyFatPercentage" or "HKQuantityTypeIdentifierRespiratoryRate")) continue;
            if (!Time(reader.GetAttribute("startDate"), out var start) || !Time(reader.GetAttribute("endDate"), out var end)) continue;

            var source = reader.GetAttribute("sourceName") ?? "";
            var watch = source.Contains("Watch", StringComparison.OrdinalIgnoreCase)
                || (reader.GetAttribute("device")?.Contains("Watch", StringComparison.OrdinalIgnoreCase) ?? false);
            var value = reader.GetAttribute("value") ?? "";

            if (type == "HKCategoryTypeIdentifierSleepAnalysis")
            {
                if (Stage(value) is { } stage && end > start) sleep.Add(new Sample(source, watch, stage, start, end));
                continue;
            }

            if (!double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) || number <= 0 || number > 1_000_000) continue;
            var date = DateOnly.FromDateTime(start.DateTime);
            switch (type)
            {
                case "HKQuantityTypeIdentifierStepCount":
                    steps[(date, source, watch)] = steps.GetValueOrDefault((date, source, watch)) + number;
                    break;
                case "HKQuantityTypeIdentifierRestingHeartRate":
                    resting.Add(new DailyHealthValue(date, (decimal)number));
                    break;
                case "HKQuantityTypeIdentifierRespiratoryRate":
                    breathing.Add(new DailyHealthValue(date, (decimal)number));
                    break;
                case "HKQuantityTypeIdentifierBodyMass":
                    var factor = reader.GetAttribute("unit") switch { "lb" => 0.45359237, "st" => 6.35029318, "g" => 0.001, _ => 1.0 };
                    weights.Add(new WeightSample(start, Math.Round((decimal)(number * factor), 2)));
                    break;
                default:
                    fat.Add(new BodyFatSample(start, (decimal)(number <= 1 ? number * 100 : number)));
                    break;
            }
        }

        // iPhone and Watch both count the same steps: a day takes one device, the watch when it has any.
        var perDay = steps.GroupBy(s => s.Key.Date)
            .Select(day => new StepsDay(day.Key, (long)Math.Round(day.OrderByDescending(s => s.Key.Watch).ThenByDescending(s => s.Value).First().Value)))
            .OrderBy(d => d.Date).ToList();

        // A night has many breathing readings: the day keeps their average.
        var respiratory = breathing.GroupBy(v => v.Date).Select(g => new DailyHealthValue(g.Key, Math.Round(g.Average(v => v.Value), 1))).ToList();

        return new HealthArchive(perDay, Nights(sleep), resting, [], weights, fat, respiratory);
    }

    /// <summary>Samples become sleeps per source; where sources overlap the most detailed one wins.</summary>
    private static List<SleepRecord> Nights(List<Sample> samples)
    {
        var sessions = new List<(List<Sample> Samples, DateTimeOffset Start, DateTimeOffset End)>();
        foreach (var source in samples.GroupBy(s => s.Source))
        {
            List<Sample>? current = null;
            var end = DateTimeOffset.MinValue;
            foreach (var sample in source.OrderBy(s => s.Start))
            {
                if (current is null || sample.Start - end > SleepGap)
                {
                    if (current is not null) sessions.Add((current, current[0].Start, end));
                    current = [];
                    end = sample.End;
                }
                current.Add(sample);
                if (sample.End > end) end = sample.End;
            }
            if (current is not null) sessions.Add((current, current[0].Start, end));
        }

        var picked = new List<(List<Sample> Samples, DateTimeOffset Start, DateTimeOffset End)>();
        foreach (var session in sessions
            .Where(s => s.Samples.Any(x => x.Type != "AWAKE"))
            .OrderByDescending(s => s.Samples.Any(x => x.Type is "DEEP" or "REM" or "LIGHT"))
            .ThenByDescending(s => s.Samples[0].Watch)
            .ThenByDescending(s => s.End - s.Start))
        {
            if (!picked.Any(p => session.Start < p.End && p.Start < session.End)) picked.Add(session);
        }

        return [.. picked.OrderBy(s => s.Start).Select(s => new SleepRecord(
            $"apple:{s.Start.UtcDateTime:yyyyMMddHHmm}", s.Start, s.End,
            [.. s.Samples.Select(x => new SleepStage(x.Type, x.Start, x.End))]))];
    }

    /// <summary>"In bed" isn't sleep, so it has no stage.</summary>
    private static string? Stage(string value) => value switch
    {
        "HKCategoryValueSleepAnalysisAwake" => "AWAKE",
        "HKCategoryValueSleepAnalysisAsleepCore" => "LIGHT",
        "HKCategoryValueSleepAnalysisAsleepDeep" => "DEEP",
        "HKCategoryValueSleepAnalysisAsleepREM" => "REM",
        "HKCategoryValueSleepAnalysisAsleep" or "HKCategoryValueSleepAnalysisAsleepUnspecified" => "ASLEEP",
        _ => null,
    };

    /// <summary>"2024-01-31 23:10:00 +0100".</summary>
    private static bool Time(string? text, out DateTimeOffset time)
    {
        time = default;
        if (text is not { Length: 25 }) return false;
        return DateTimeOffset.TryParseExact(text.Insert(23, ":"), "yyyy-MM-dd HH:mm:ss zzz",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out time);
    }
}
