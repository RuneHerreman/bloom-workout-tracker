namespace Bloom.Application.SessionPlans;

/// <summary>
/// The one rep max and its inverse, as the mean of Epley and Brzycki (like <see cref="Goals.OneRepMax"/>), with reps in
/// reserve counted as reps still in the tank. A <c>repsFactor</c> other than 1 is a person's own correction for one
/// exercise (<see cref="Calibration"/>): how many reps they get at a share of their max against the average lifter.
/// </summary>
public static class LoadMath
{
    /// <summary>Above this many reps to failure the formulas say nothing (as <c>MAX_REPS</c> in the app).</summary>
    public const int MaxReps = 15;

    public static int RepsToFailure(int reps, int? rir) => reps + Math.Max(0, rir ?? 0);

    /// <summary>One rep max over the weight lifted for <paramref name="repsToFailure"/> reps to failure.</summary>
    public static double Factor(double repsToFailure, double repsFactor = 1)
    {
        var r = Math.Max(1, repsToFailure);
        if (r <= 1) return 1;
        var e = 1 + (r - 1) * repsFactor;
        return (1 + e / 30d + 36d / (37 - Math.Min(e, 36))) / 2;
    }

    /// <summary>Null when the set can't say: no weight, no reps, or more than <see cref="MaxReps"/> reps to failure.</summary>
    public static double? Estimate(double kg, int reps, int? rir, double repsFactor = 1)
    {
        var r = RepsToFailure(reps, rir);
        if (kg <= 0 || reps <= 0 || r > MaxReps) return null;
        return kg * Factor(r, repsFactor);
    }

    /// <summary>The weight for <paramref name="reps"/> with <paramref name="rir"/> left; 0 when the formulas can't say.</summary>
    public static double WeightFor(double oneRepMax, int reps, int rir, double repsFactor = 1)
    {
        var r = RepsToFailure(reps, rir);
        if (oneRepMax <= 0 || reps <= 0 || r > MaxReps) return 0;
        return oneRepMax / Factor(r, repsFactor);
    }

    public static double RoundDown(double weight, double step) => step <= 0 ? weight : Math.Floor(weight / step + 1e-9) * step;

    public static double RoundNearest(double weight, double step) => step <= 0 ? weight : Math.Round(weight / step, MidpointRounding.AwayFromZero) * step;
}

/// <summary>One set that says something about strength: a working set with a weight, its reps and the RIR logged with it.</summary>
public sealed record StrengthSet(DateOnly Day, double Kg, int Reps, int? Rir);

/// <summary>
/// A person's own reps-at-a-share-of-max for one exercise. People differ, more so at lighter loads, and so do exercises
/// (Nuzzo et al. 2024, a meta-regression of 269 studies, needed separate tables for bench press and leg press), so one
/// formula is a starting point. The fit: the first working set of each session with a logged RIR, grouped into six-week
/// blocks in which strength counts as steady; the reps factor that makes each block's one rep max estimates agree best.
/// It is pulled towards 1 (the average formula) by how few sets it has, and only used with enough spread in reps.
/// </summary>
public static class Calibration
{
    public const int MinSets = 6;
    /// <summary>Reps to failure must span at least this much, or there's nothing to tell factors apart.</summary>
    public const int MinSpread = 3;
    public const int BlockDays = 42;
    /// <summary>The fit counts as many sets' worth as it has, against this many for the average formula.</summary>
    public const double PriorSets = 10;
    public const double MinFactor = 0.6, MaxFactor = 1.6;

    /// <param name="Sets">How many sets the fit used; 0 when it used none.</param>
    public sealed record Result(double Factor, int Sets);

    public static readonly Result None = new(1, 0);

    /// <param name="firstSets">The first working set of each session, any order; only those with a logged RIR count.</param>
    public static Result Fit(IEnumerable<StrengthSet> firstSets)
    {
        var sets = firstSets.Where(s => s.Rir is not null && s.Kg > 0 && s.Reps > 0 && LoadMath.RepsToFailure(s.Reps, s.Rir) <= LoadMath.MaxReps).ToList();
        var blocks = sets.GroupBy(s => s.Day.DayNumber / BlockDays).Where(b => b.Count() >= 2).ToList();
        var used = blocks.SelectMany(b => b).ToList();
        if (used.Count < MinSets) return None;
        var spread = used.Max(s => LoadMath.RepsToFailure(s.Reps, s.Rir)) - used.Min(s => LoadMath.RepsToFailure(s.Reps, s.Rir));
        if (spread < MinSpread) return None;

        double best = 1, bestError = double.MaxValue;
        for (var f = MinFactor; f <= MaxFactor + 1e-9; f += 0.02)
        {
            double error = 0;
            foreach (var block in blocks)
            {
                var logs = block.Select(s => Math.Log(LoadMath.Estimate(s.Kg, s.Reps, s.Rir, f)!.Value)).ToList();
                var mean = logs.Average();
                error += logs.Sum(l => (l - mean) * (l - mean));
            }
            if (error < bestError - 1e-12) (best, bestError) = (f, error);
        }
        var weight = used.Count / (used.Count + PriorSets);
        return new Result(Math.Round(1 + (best - 1) * weight, 3), used.Count);
    }
}
