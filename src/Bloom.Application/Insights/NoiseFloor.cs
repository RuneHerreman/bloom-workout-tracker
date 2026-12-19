namespace Bloom.Application.Insights;

/// <summary>One measure on a day.</summary>
public readonly record struct NoiseReading(DateOnly Date, double Value);

public enum ChangeVerdict
{
    /// <summary>Too few readings to know what normal is: no tag.</summary>
    Unknown,
    /// <summary>Inside the usual day-to-day wobble.</summary>
    WithinNoise,
    /// <summary>Bigger than the wobble can explain.</summary>
    Clear,
}

/// <summary>
/// Is a change bigger than a person's day-to-day noise (#327)? Hopkins' typical error (2000, Sports Med 30:1-15) is the
/// within-person spread of repeated measures; here the spread of the readings around a straight trend line over the last 90
/// days, so a steady climb isn't mistaken for noise. A change is clear beyond 2 × √2 × that error: the difference of two noisy
/// measures, about 95% sure not to be chance. One module for every place that shows the tag. Pure.
/// </summary>
public static class NoiseFloor
{
    public const int WindowDays = 90;
    public const int MinReadings = 8;
    private const double Factor = 2 * 1.4142135623730951;

    /// <param name="readings">Any order; one or more a day.</param>
    /// <returns>The typical error in the unit of the readings, or null with fewer than <see cref="MinReadings"/> in the window.</returns>
    public static double? TypicalError(IEnumerable<NoiseReading> readings, DateOnly today)
    {
        var recent = readings
            .Where(r => r.Date <= today && today.DayNumber - r.Date.DayNumber < WindowDays)
            .OrderBy(r => r.Date)
            .ToList();
        if (recent.Count < MinReadings) return null;

        var x = recent.Select(r => (double)r.Date.DayNumber).ToArray();
        var y = recent.Select(r => r.Value).ToArray();
        var meanX = x.Average();
        var meanY = y.Average();
        var spread = x.Sum(v => (v - meanX) * (v - meanX));
        var slope = spread == 0 ? 0 : x.Zip(y, (a, b) => (a - meanX) * (b - meanY)).Sum() / spread;
        var sumSquares = y.Select((v, i) => Math.Pow(v - (meanY + slope * (x[i] - meanX)), 2)).Sum();
        return Math.Sqrt(sumSquares / (recent.Count - 2));
    }

    /// <summary>The smallest change that counts as clear.</summary>
    public static double Threshold(double typicalError) => Factor * typicalError;

    public static ChangeVerdict Judge(double change, double? typicalError) =>
        typicalError is null ? ChangeVerdict.Unknown
            : Math.Abs(change) > Threshold(typicalError.Value) ? ChangeVerdict.Clear
            : ChangeVerdict.WithinNoise;

    public static ChangeVerdict Judge(double change, IEnumerable<NoiseReading> readings, DateOnly today) =>
        Judge(change, TypicalError(readings, today));
}
