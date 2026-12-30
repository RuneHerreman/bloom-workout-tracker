using System.Text.Json;
using Bloom.Application.Contracts.Ports;

namespace Bloom.Infrastructure.IntervalsIcu;

/// <summary>Puts intervals.icu's separate streams (a list of values each) together into the points of a track.</summary>
internal static class IntervalsIcuTrack
{
    /// <summary>Empty when there is no GPS. Samples without a position (no signal yet) are left out.</summary>
    internal static IReadOnlyList<ActivityTrackPoint> From(DateTime startedAt, IReadOnlyList<IntervalsIcuStreamData> streams)
    {
        double?[] Values(string type) => streams.FirstOrDefault(s => s.Type == type) is { } stream ? Numbers(stream.Data) : [];

        if (streams.FirstOrDefault(s => s.Type == "latlng") is not { } position) return [];
        var (lat, lng) = Positions(position);
        var time = Values("time");
        var (altitude, heartRate, cadence, power) = (Values("altitude"), Values("heartrate"), Values("cadence"), Values("watts"));

        var track = new List<ActivityTrackPoint>();
        for (var i = 0; i < Math.Min(Math.Min(lat.Length, lng.Length), time.Length); i++)
        {
            if (lat[i] is not { } latitude || lng[i] is not { } longitude || time[i] is not { } seconds) continue;
            track.Add(new ActivityTrackPoint(startedAt.AddSeconds(seconds), latitude, longitude,
                At(altitude, i), Whole(At(heartRate, i)), Whole(At(cadence, i)), Whole(At(power, i))));
        }
        return track;
    }

    /// <summary>Latitudes in data and longitudes in data2, or a [lat, lng] pair per sample. Any other shape is an error, not "no GPS".</summary>
    private static (double?[] Lat, double?[] Lng) Positions(IntervalsIcuStreamData stream)
    {
        if (stream.Data2.ValueKind == JsonValueKind.Array) return (Numbers(stream.Data), Numbers(stream.Data2));
        if (stream.Data.ValueKind != JsonValueKind.Array) return ([], []);

        var samples = stream.Data.EnumerateArray().ToList();
        if (samples.Any(s => s.ValueKind is not (JsonValueKind.Array or JsonValueKind.Null)))
            throw new InvalidDataException("intervals.icu sent positions in a shape Bloom doesn't know.");
        double? Part(JsonElement sample, int i) =>
            sample.ValueKind == JsonValueKind.Array && sample.GetArrayLength() == 2 ? Number(sample[i]) : null;
        return ([.. samples.Select(s => Part(s, 0))], [.. samples.Select(s => Part(s, 1))]);
    }

    private static double?[] Numbers(JsonElement data) =>
        data.ValueKind == JsonValueKind.Array ? [.. data.EnumerateArray().Select(Number)] : [];

    private static double? Number(JsonElement value) => value.ValueKind == JsonValueKind.Number ? value.GetDouble() : null;

    private static double? At(double?[] values, int i) => i < values.Length ? values[i] : null;

    private static int? Whole(double? value) => value is { } v ? (int)Math.Round(v) : null;
}
