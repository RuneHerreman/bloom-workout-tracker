namespace Bloom.Application.Routes;

/// <summary>
/// Metres climbed and descended. Adding up every rise counts the sensor's wobble as climbing: a flat 10 km read 250 m up
/// with a barometer and 800 m with a phone's GPS. So the heights are averaged over <see cref="SmoothingM"/> around each
/// point first, and a rise only counts once it is more than the noise left in the file: 3 m for a barometer, up to 10 m
/// for GPS heights. Pure, and the same as <c>climb</c> in <c>frontend/bloom/src/utils/climb.ts</c>.
/// </summary>
public static class Climb
{
    /// <summary>Heights are averaged over this many metres either side.</summary>
    public const double SmoothingM = 45;
    public const double MinRiseM = 3;
    public const double MaxRiseM = 10;
    /// <summary>
    /// How far heights stray (RMS) from their own average. A barometer stays under about 0.4 m, also on hills and with
    /// heights in whole metres; GPS heights are near 1 m or more.
    /// </summary>
    private const double QuietM = 0.4;
    private const double NoisyM = 0.9;

    /// <param name="points">Distance along the track and height, in metres, in order.</param>
    public static (double GainM, double LossM) Of(IReadOnlyList<(double DistanceM, double EleM)> points)
    {
        if (points.Count < 2) return (0, 0);
        var smooth = new double[points.Count];
        double sum = 0, squares = 0;
        var (from, to) = (0, 0);
        for (var i = 0; i < points.Count; i++)
        {
            while (to < points.Count && points[to].DistanceM <= points[i].DistanceM + SmoothingM) sum += points[to++].EleM;
            while (points[from].DistanceM < points[i].DistanceM - SmoothingM) sum -= points[from++].EleM;
            smooth[i] = sum / (to - from);
            squares += (points[i].EleM - smooth[i]) * (points[i].EleM - smooth[i]);
        }
        var noise = Math.Sqrt(squares / points.Count);
        var rise = MinRiseM + (MaxRiseM - MinRiseM) * Math.Clamp((noise - QuietM) / (NoisyM - QuietM), 0, 1);
        return (Rises(smooth, rise, 1), Rises(smooth, rise, -1));
    }

    /// <summary>The rises of at least <paramref name="least"/>, each from its lowest to its highest point (upside down for descents).</summary>
    private static double Rises(double[] heights, double least, int sign)
    {
        double total = 0, low = sign * heights[0], high = low;
        var rising = false;
        foreach (var height in heights)
        {
            var h = sign * height;
            if (rising)
            {
                if (h > high) high = h;
                else if (high - h >= least) { total += high - low; low = h; rising = false; }
            }
            else if (h < low) low = h;
            else if (h - low >= least) { high = h; rising = true; }
        }
        return rising ? total + high - low : total;
    }
}
