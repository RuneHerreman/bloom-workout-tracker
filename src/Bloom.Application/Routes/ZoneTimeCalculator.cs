using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Application.Routes;

/// <summary>
/// Counts a route's moving time per heart-rate zone. Pure maths, no I/O.
/// <list type="bullet">
/// <item>Every pair of neighbouring stream samples with a clock counts for its duration when it is moving
/// (<see cref="RouteAnalyzer.MovingSpeedMps"/> or faster) and is put in the zone of its heart rate (the mean of both ends,
/// or the one end that has a reading). Stops, pauses and samples without any reading add nothing.</item>
/// <item>The result is scaled to the route's moving time, so the zones add up to exactly it, also when the sensor
/// dropped out for a while (those stretches are assumed to look like the ones measured).</item>
/// </list>
/// </summary>
public static class ZoneTimeCalculator
{
    public static ZoneTimes Calculate(RouteStreams streams, RouteStats stats, HeartRateZones zones)
    {
        var fingerprint = zones.Fingerprint;
        if (streams.Hr is not { } hr || streams.TimeS is not { } time || stats.MovingSeconds is not > 0)
            return ZoneTimes.Create(fingerprint, []);

        var weight = new double[HeartRateZones.ZoneCount];
        for (var i = 1; i < streams.Count; i++)
        {
            if (time[i - 1] is not { } t0 || time[i] is not { } t1 || t1 <= t0) continue;
            var dt = t1 - t0;
            // Without any distance (indoors) there is no speed to tell a stop by: all of it counts.
            if (stats.DistanceM > 0 && (streams.DistanceM[i] - streams.DistanceM[i - 1]) / dt < RouteAnalyzer.MovingSpeedMps) continue;

            double? beat = (hr[i - 1], hr[i]) switch
            {
                ({ } a, { } b) => (a + b) / 2.0,
                ({ } a, null) => a,
                (null, { } b) => b,
                _ => null,
            };
            if (beat is { } bpm) weight[zones.ZoneOf(bpm)] += dt;
        }

        var total = weight.Sum();
        if (total <= 0) return ZoneTimes.Create(fingerprint, []);

        var moving = Math.Round(stats.MovingSeconds.Value, 1);
        var seconds = weight.Select(w => Math.Round(moving * w / total, 1)).ToArray();
        // Rounding each zone can leave a tenth over or short: the biggest zone absorbs it, so they sum to moving time.
        var biggest = Array.IndexOf(seconds, seconds.Max());
        seconds[biggest] = Math.Max(0, Math.Round(seconds[biggest] + moving - seconds.Sum(), 1));
        return ZoneTimes.Create(fingerprint, seconds);
    }
}
