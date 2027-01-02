namespace Bloom.Application.Nutrition;

/// <summary>Food eaten close together: its first entry's time (minutes since local midnight) and its share of the day's kcal.</summary>
public readonly record struct Occasion(int Minute, double Kcal);

/// <summary>A usual meal: when it happens (minutes since local midnight) and its median share of the day's kcal.</summary>
public readonly record struct UsualMeal(int Minute, double Share);

/// <summary>What a meal left today can hold. A <see cref="Share"/> of 0 is everything left after the usual meals: a <see cref="Snack"/> when it is small enough.</summary>
public readonly record struct MealLeft(int Minute, double Share, bool Snack, double Kcal, double ProteinG, double CarbsG, double FatG);

/// <summary>
/// Your eating pattern from your own log (#179), pure maths like <see cref="Expenditure"/>: entries less than
/// <see cref="GapMinutes"/> apart are one occasion, the usual meals are a circular 1-D k-means over the occasions of the
/// complete days, and what is left today is split over the meals still to come by their shares.
/// </summary>
public static class EatingPattern
{
    public const int GapMinutes = 45;
    public const int WindowMinutes = 90;
    public const int LearnDays = 28;
    /// <summary>More than this left after the usual meals isn't a snack any more.</summary>
    public const double MaxSnackKcal = 400;
    private const int Day = 1440;

    /// <summary>Entries (local minute of day, kcal) → occasions: a gap of <see cref="GapMinutes"/> or more starts a new one.</summary>
    public static IReadOnlyList<Occasion> Occasions(IEnumerable<(int Minute, double Kcal)> entries)
        => Group(entries, e => e.Minute)
            .Select(o => new Occasion(o[0].Minute, o.Sum(e => e.Kcal)))
            .ToList();

    /// <summary>Items in time order, split wherever the gap to the previous one is <see cref="GapMinutes"/> or more.</summary>
    public static IReadOnlyList<IReadOnlyList<T>> Group<T>(IEnumerable<T> items, Func<T, long> minute)
    {
        var result = new List<List<T>>();
        long? last = null;
        foreach (var item in items.OrderBy(minute))
        {
            if (last is { } previous && minute(item) - previous < GapMinutes) result[^1].Add(item);
            else result.Add([item]);
            last = minute(item);
        }
        return result;
    }

    /// <summary>
    /// The usual meals of <paramref name="days"/> (each a complete day's occasions). With <paramref name="fixedMeals"/>
    /// (2-6) that many meals: the learned ones when the log has that many, else spread over the waking hours.
    /// </summary>
    public static IReadOnlyList<UsualMeal> Usual(IReadOnlyList<IReadOnlyList<Occasion>> days, int? fixedMeals, int wakeFrom, int wakeTo)
    {
        days = days.Where(d => d.Sum(o => o.Kcal) > 0).ToList();
        if (days.Count < Expenditure.MinCompleteDays) return fixedMeals is { } n ? Spread(n, wakeFrom, wakeTo) : Default(wakeFrom, wakeTo);

        var perDay = days.Select(d => d.Count).Order().ToList();
        var learned = Math.Max(1, (int)Math.Round(Median(perDay.Select(c => (double)c).ToList()), MidpointRounding.AwayFromZero));
        if (fixedMeals is { } fixedCount && fixedCount != learned) return Spread(fixedCount, wakeFrom, wakeTo);

        var points = days.SelectMany(d => d.Select(o => o.Minute)).ToList();
        var centers = Cluster(points, learned);
        var shares = centers.Select(_ => new List<double>()).ToList();
        foreach (var day in days)
        {
            var total = day.Sum(o => o.Kcal);
            var perCenter = new double[centers.Count];
            foreach (var o in day) perCenter[Nearest(centers, o.Minute)] += o.Kcal / total;
            for (var i = 0; i < centers.Count; i++)
                if (perCenter[i] > 0) shares[i].Add(perCenter[i]);
        }
        return centers.Select((c, i) => new UsualMeal((int)Math.Round(c) % Day, shares[i].Count > 0 ? Median(shares[i].Order().ToList()) : 0))
            .Where(m => m.Share > 0).OrderBy(m => m.Minute).ToList();
    }

    /// <summary>Three meals at from + 1 h, the midpoint and to − 4 h of the waking hours, sharing 30 / 35 / 35 %.</summary>
    public static IReadOnlyList<UsualMeal> Default(int wakeFrom, int wakeTo) =>
    [
        new((wakeFrom + 1) * 60, 0.30),
        new((wakeFrom + wakeTo) * 30, 0.35),
        new((wakeTo - 4) * 60, 0.35),
    ];

    /// <summary><paramref name="count"/> equal meals evenly over from + 1 h to to − 4 h.</summary>
    public static IReadOnlyList<UsualMeal> Spread(int count, int wakeFrom, int wakeTo)
    {
        if (count == 3) return Default(wakeFrom, wakeTo);
        var first = (wakeFrom + 1) * 60;
        var last = Math.Max(first, (wakeTo - 4) * 60);
        return Enumerable.Range(0, count).Select(i => new UsualMeal(count == 1 ? first : first + (last - first) * i / (count - 1), 1.0 / count)).ToList();
    }

    /// <summary>
    /// The meals still to come at <paramref name="now"/> and what each can hold of what is left today (never negative).
    /// A usual meal is left while it isn't more than <see cref="WindowMinutes"/> past and nothing was eaten within that
    /// window of it; with every meal done, what is left is one snack up to <see cref="MaxSnackKcal"/>,
    /// else one meal now without a usual share. Nothing left means no meals.
    /// </summary>
    public static IReadOnlyList<MealLeft> Left(
        IReadOnlyList<UsualMeal> usual, IReadOnlyList<Occasion> today, int now, double kcal, double proteinG, double carbsG, double fatG)
    {
        kcal = Math.Max(0, kcal);
        if (kcal < 1) return [];
        var left = usual
            .Where(m => now - m.Minute <= WindowMinutes && !today.Any(o => Math.Abs(o.Minute - m.Minute) <= WindowMinutes))
            .ToList();
        if (left.Count == 0) return [new MealLeft(now, 0, kcal <= MaxSnackKcal, kcal, Math.Max(0, proteinG), Math.Max(0, carbsG), Math.Max(0, fatG))];

        var together = left.Sum(m => m.Share);
        return left.Select(m =>
        {
            var part = together > 0 ? m.Share / together : 1.0 / left.Count;
            return new MealLeft(m.Minute, m.Share, false, kcal * part, Math.Max(0, proteinG) * part, Math.Max(0, carbsG) * part, Math.Max(0, fatG) * part);
        }).ToList();
    }

    /// <summary>Whether two times of day are within <see cref="WindowMinutes"/> of each other, across midnight too.</summary>
    public static bool Around(int a, int b) => Distance(a, b) <= WindowMinutes;

    private static double Median(IReadOnlyList<double> sorted) =>
        sorted.Count % 2 == 1 ? sorted[sorted.Count / 2] : (sorted[sorted.Count / 2 - 1] + sorted[sorted.Count / 2]) / 2;

    private static double Distance(double a, double b)
    {
        var d = Math.Abs(a - b);
        return Math.Min(d, Day - d);
    }

    private static int Nearest(IReadOnlyList<double> centers, int minute)
    {
        var best = 0;
        for (var i = 1; i < centers.Count; i++)
            if (Distance(centers[i], minute) < Distance(centers[best], minute)) best = i;
        return best;
    }

    /// <summary>Circular k-means: starts at evenly spaced quantiles of the times, centres are circular means.</summary>
    private static List<double> Cluster(IReadOnlyList<int> points, int k)
    {
        var sorted = points.Order().ToList();
        var centers = Enumerable.Range(0, k).Select(i => (double)sorted[(int)((i + 0.5) * sorted.Count / k)]).ToList();
        for (var round = 0; round < 50; round++)
        {
            var next = centers.Select((c, i) =>
            {
                var members = points.Where(p => Nearest(centers, p) == i).ToList();
                if (members.Count == 0) return c;
                var sin = members.Sum(p => Math.Sin(p * 2 * Math.PI / Day));
                var cos = members.Sum(p => Math.Cos(p * 2 * Math.PI / Day));
                var angle = Math.Atan2(sin, cos) * Day / (2 * Math.PI);
                return (angle + Day) % Day;
            }).ToList();
            if (next.Zip(centers).All(p => Distance(p.First, p.Second) < 0.5)) { centers = next; break; }
            centers = next;
        }
        return centers;
    }
}
