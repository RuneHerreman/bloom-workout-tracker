namespace Bloom.Application.Goals;

/// <summary>The estimated one rep max, as in <c>frontend/bloom/src/utils/bodyMath.ts</c>: the mean of Epley and Brzycki.</summary>
public static class OneRepMax
{
    /// <summary>Up to this many reps to failure (reps plus reps in reserve) the formulas hold.</summary>
    public const int ReliableReps = 10;

    /// <summary>Null when the set is too long to say; a set without RIR counts as taken to failure.</summary>
    public static double? Estimate(double kg, int reps, int? rir)
    {
        var r = reps + Math.Max(0, rir ?? 0);
        if (kg <= 0 || reps <= 0 || r > ReliableReps) return null;
        return r <= 1 ? kg : kg * (1 + r / 30d + 36d / (37 - r)) / 2;
    }
}
