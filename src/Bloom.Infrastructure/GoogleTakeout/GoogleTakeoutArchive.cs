using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Text.RegularExpressions;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;

namespace Bloom.Infrastructure.GoogleTakeout;

/// <summary>
/// The Fitbit folder of a Google Takeout zip: steps (minute by minute, in UTC), sleep (local times), resting heart
/// rate and the daily HRV summary. Weight is left out: the export doesn't say which unit it is in.
/// </summary>
public sealed partial class GoogleTakeoutArchive : IHealthArchive
{
    public string Name => "google-takeout";
    public string DisplayName => "Google Takeout";
    public HealthDataSource Origin => HealthDataSource.Fitbit;

    /// <summary>No single file of an export comes near this; anything bigger isn't read.</summary>
    private const long MaxEntryBytes = 100L * 1024 * 1024;

    [GeneratedRegex(@"Global Export Data/steps-[\d-]+\.json$", RegexOptions.IgnoreCase)]
    private static partial Regex StepsFile();
    [GeneratedRegex(@"Global Export Data/sleep-[\d-]+\.json$", RegexOptions.IgnoreCase)]
    private static partial Regex SleepFile();
    [GeneratedRegex(@"Global Export Data/resting_heart_rate-[\d-]+\.json$", RegexOptions.IgnoreCase)]
    private static partial Regex RestingFile();
    [GeneratedRegex(@"Daily Heart Rate Variability Summary[^/]*\.csv$", RegexOptions.IgnoreCase)]
    private static partial Regex HrvFile();

    public async Task<HealthArchive?> Read(Stream zip, TimeZoneInfo zone, CancellationToken ct = default)
    {
        try
        {
            using var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);
            var steps = new Dictionary<DateOnly, long>();
            var sleep = new Dictionary<string, SleepRecord>();
            var resting = new List<DailyHealthValue>();
            var hrv = new List<DailyHealthValue>();
            var found = false;

            foreach (var entry in archive.Entries.Where(e => e.Length <= MaxEntryBytes).OrderBy(e => e.FullName, StringComparer.Ordinal))
            {
                if (StepsFile().IsMatch(entry.FullName))
                {
                    found = true;
                    await ForEach(entry, item => AddSteps(item, zone, steps), ct);
                }
                else if (SleepFile().IsMatch(entry.FullName))
                {
                    found = true;
                    await ForEach(entry, item => { if (Sleep(item, zone) is { } night) sleep[night.Id] = night; }, ct);
                }
                else if (RestingFile().IsMatch(entry.FullName))
                {
                    found = true;
                    await ForEach(entry, item => AddResting(item, resting), ct);
                }
                else if (HrvFile().IsMatch(entry.FullName))
                {
                    found = true;
                    await AddHrv(entry, hrv, ct);
                }
            }

            return found
                ? new HealthArchive([.. steps.OrderBy(s => s.Key).Select(s => new StepsDay(s.Key, s.Value))], [.. sleep.Values], resting, hrv, [], [], [])
                : null;
        }
        catch (Exception ex) when (ex is InvalidDataException or JsonException)
        {
            throw new InvalidHealthRecordException("The file is damaged or not a complete zip.");
        }
    }

    private static async Task ForEach(ZipArchiveEntry entry, Action<JsonElement> use, CancellationToken ct)
    {
        await using var stream = entry.Open();
        await foreach (var item in JsonSerializer.DeserializeAsyncEnumerable<JsonElement>(stream, cancellationToken: ct))
            if (item.ValueKind == JsonValueKind.Object) use(item);
    }

    private static string? Text(JsonElement item, string name) =>
        item.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>"01/31/24 08:00:00".</summary>
    private static bool Stamp(string? text, out DateTime time) =>
        DateTime.TryParseExact(text, "MM/dd/yy HH:mm:ss", CultureInfo.InvariantCulture, DateTimeStyles.None, out time);

    private static DateTimeOffset Local(DateTime time, TimeZoneInfo zone) => new(time, zone.GetUtcOffset(time));

    private static void AddSteps(JsonElement item, TimeZoneInfo zone, Dictionary<DateOnly, long> days)
    {
        if (!Stamp(Text(item, "dateTime"), out var utc)) return;
        if (!long.TryParse(Text(item, "value"), NumberStyles.Integer, CultureInfo.InvariantCulture, out var count) || count is <= 0 or > 100_000) return;
        var date = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), zone));
        days[date] = days.GetValueOrDefault(date) + count;
    }

    private static void AddResting(JsonElement item, List<DailyHealthValue> into)
    {
        if (!item.TryGetProperty("value", out var value) || value.ValueKind != JsonValueKind.Object) return;
        if (!value.TryGetProperty("value", out var bpm) || bpm.ValueKind != JsonValueKind.Number) return;
        var number = bpm.GetDouble();
        if (number is <= 0 or > 300 || !Stamp(Text(item, "dateTime"), out var day)) return;
        into.Add(new DailyHealthValue(DateOnly.FromDateTime(day), (decimal)Math.Round(number, 1)));
    }

    private static SleepRecord? Sleep(JsonElement item, TimeZoneInfo zone)
    {
        if (!item.TryGetProperty("logId", out var id)) return null;
        if (!DateTime.TryParse(Text(item, "startTime"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var start)
            || !DateTime.TryParse(Text(item, "endTime"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var end)) return null;

        var stages = new List<SleepStage>();
        if (item.TryGetProperty("levels", out var levels) && levels.ValueKind == JsonValueKind.Object
            && levels.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array)
        {
            foreach (var span in data.EnumerateArray())
            {
                var type = Text(span, "level") switch
                {
                    "wake" or "awake" => "AWAKE",
                    "light" => "LIGHT",
                    "deep" => "DEEP",
                    "rem" => "REM",
                    "asleep" => "ASLEEP",
                    "restless" => "RESTLESS",
                    _ => null,
                };
                if (type is null || !DateTime.TryParse(Text(span, "dateTime"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var at)) continue;
                if (!span.TryGetProperty("seconds", out var seconds) || !seconds.TryGetInt32(out var length) || length is <= 0 or > 86_400) continue;
                stages.Add(new SleepStage(type, Local(at, zone), Local(at.AddSeconds(length), zone)));
            }
        }

        return new SleepRecord($"takeout:{id}", Local(start, zone), Local(end, zone), stages);
    }

    /// <summary>A header row, then "timestamp,rmssd,..." per night.</summary>
    private static async Task AddHrv(ZipArchiveEntry entry, List<DailyHealthValue> into, CancellationToken ct)
    {
        using var reader = new StreamReader(entry.Open());
        var header = (await reader.ReadLineAsync(ct))?.Split(',');
        if (header is null) return;
        var time = Array.IndexOf(header, "timestamp");
        var rmssd = Array.IndexOf(header, "rmssd");
        if (time < 0 || rmssd < 0) return;

        while (await reader.ReadLineAsync(ct) is { } line)
        {
            var cells = line.Split(',');
            if (cells.Length <= Math.Max(time, rmssd) || cells[time].Length < 10) continue;
            if (!DateOnly.TryParseExact(cells[time][..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) continue;
            if (double.TryParse(cells[rmssd], NumberStyles.Float, CultureInfo.InvariantCulture, out var ms) && ms is > 0 and < 1000)
                into.Add(new DailyHealthValue(date, (decimal)ms));
        }
    }
}
