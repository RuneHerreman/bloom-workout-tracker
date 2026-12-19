namespace Bloom.Application.Nutrition;

/// <summary>The macro a swap keeps the same.</summary>
public enum KeptMacro { Kcal, Protein, Carbs, Fat }

/// <summary>What a meal should hold; a macro left null doesn't count.</summary>
public sealed record MacroTarget(double? Kcal, double? Protein, double? Carbs = null, double? Fat = null);

/// <summary>
/// The maths of changing a meal or recipe by talking (#290): amounts of chosen foods that fit macros, and swapping one
/// ingredient for another while keeping a macro. Pure, no I/O.
/// </summary>
public static class MealTuning
{
    public const double MaxGrams = 1000;
    private const int Rounds = 500;
    /// <summary>How hard amounts stay near where they started when several answers fit equally well.</summary>
    private const double Ridge = 1e-3;
    private static readonly double[] Weights = [2, 3, 1, 1];

    private static double[] Vector(Macros m) => [m.Kcal, m.Protein, m.Carbs, m.Fat];

    private static double Get(Macros m, KeptMacro macro) => macro switch
    {
        KeptMacro.Kcal => m.Kcal,
        KeptMacro.Protein => m.Protein,
        KeptMacro.Carbs => m.Carbs,
        _ => m.Fat,
    };

    public static Macros At(Macros per100G, double grams) => per100G * (grams / 100);

    public static Macros Total(IReadOnlyList<Macros> per100G, IReadOnlyList<double> grams) =>
        per100G.Zip(grams, At).Aggregate(default(Macros), (sum, m) => sum + m);

    /// <summary>How far each counted macro of <paramref name="totals"/> is off the target, as a fraction (0.1 = 10 %).</summary>
    public static IReadOnlyDictionary<KeptMacro, double> Off(Macros totals, MacroTarget target)
    {
        var off = new Dictionary<KeptMacro, double>();
        foreach (var (macro, wanted) in Targets(target))
            if (wanted > 0) off[macro] = Math.Abs(Get(totals, macro) - wanted) / wanted;
        return off;
    }

    private static IEnumerable<(KeptMacro Macro, double Wanted)> Targets(MacroTarget t)
    {
        if (t.Kcal is { } kcal) yield return (KeptMacro.Kcal, kcal);
        if (t.Protein is { } protein) yield return (KeptMacro.Protein, protein);
        if (t.Carbs is { } carbs) yield return (KeptMacro.Carbs, carbs);
        if (t.Fat is { } fat) yield return (KeptMacro.Fat, fat);
    }

    /// <summary>
    /// Amounts of the given foods that come closest to the target: a weighted least-squares fit of the counted macros,
    /// each relative to its target, every amount between 0 and <see cref="MaxGrams"/>. When several answers fit, the one
    /// nearest the starting amounts (scaled to the target) wins. Amounts are rounded to whole grams below 20 g, else 5 g;
    /// 0 means the food is left out.
    /// </summary>
    public static IReadOnlyList<double> Fit(IReadOnlyList<Macros> per100G, IReadOnlyList<double> start, MacroTarget target)
    {
        var n = per100G.Count;
        var a = per100G.Select(p => Vector(p).Select(v => v / 100).ToArray()).ToArray();
        var t = new double[4];
        var w = new double[4];
        foreach (var (macro, wanted) in Targets(target))
            if (wanted > 0) (t[(int)macro], w[(int)macro]) = (wanted, Weights[(int)macro] / (wanted * wanted));

        // Start from the amounts given, all scaled by one factor that fits best, so the answer stays near their proportions.
        var g = start.Select(s => Math.Clamp(s, 1, MaxGrams)).ToArray();
        double num = 0, den = 0;
        for (var m = 0; m < 4; m++)
        {
            var u = Enumerable.Range(0, n).Sum(i => a[i][m] * g[i]);
            num += w[m] * u * t[m];
            den += w[m] * u * u;
        }
        if (den > 0) g = g.Select(x => Math.Clamp(x * num / den, 0, MaxGrams)).ToArray();
        var anchor = g.ToArray();
        var spread = anchor.Select(x => Math.Max(x, 50)).ToArray();

        // Coordinate descent: each amount in turn set to its best value given the others, until it settles.
        for (var round = 0; round < Rounds; round++)
            for (var i = 0; i < n; i++)
            {
                double top = Ridge * anchor[i] / (spread[i] * spread[i]), bottom = Ridge / (spread[i] * spread[i]);
                for (var m = 0; m < 4; m++)
                {
                    if (w[m] == 0) continue;
                    var others = 0.0;
                    for (var j = 0; j < n; j++) if (j != i) others += a[j][m] * g[j];
                    top += w[m] * a[i][m] * (t[m] - others);
                    bottom += w[m] * a[i][m] * a[i][m];
                }
                g[i] = Math.Clamp(top / bottom, 0, MaxGrams);
            }

        return g.Select(Round).ToList();
    }

    public static double Round(double grams) =>
        grams < 0.5 ? 0 : grams < 20 ? Math.Round(grams, MidpointRounding.AwayFromZero) : Math.Round(grams / 5, MidpointRounding.AwayFromZero) * 5;

    /// <summary>
    /// The amounts after swapping item <paramref name="index"/> for <paramref name="incoming"/>: as much of it as gives the
    /// same kcal (unless <paramref name="incomingGrams"/> says), then the other ingredient richest in the kept macro makes up
    /// what the swap changed of it (never below a tenth of its amount); when none has any, the new food's amount does.
    /// Whole grams, in the same order, the new food at <paramref name="index"/>.
    /// </summary>
    public static IReadOnlyList<double> Swap(
        IReadOnlyList<Macros> per100G, IReadOnlyList<double> grams, int index, Macros incoming, double? incomingGrams, KeptMacro keep)
    {
        var before = Total(per100G, grams);
        var removed = At(per100G[index], grams[index]);
        var foods = per100G.ToArray();
        foods[index] = incoming;
        var g = grams.ToArray();
        g[index] = Math.Clamp(
            incomingGrams ?? (incoming.Kcal > 0 && removed.Kcal > 0 ? removed.Kcal / incoming.Kcal * 100 : grams[index]), 1, MaxGrams);

        double Density(Macros m) => keep == KeptMacro.Kcal ? m.Kcal : Get(m, keep) / Math.Max(m.Kcal, 1);
        var helper = Enumerable.Range(0, foods.Length)
            .Where(i => i != index && Get(foods[i], keep) > 0)
            .OrderByDescending(i => Density(foods[i]))
            .Cast<int?>().FirstOrDefault();
        if (helper is { } j)
            g[j] = Math.Clamp(g[j] + Gap() / (Get(foods[j], keep) / 100), grams[j] * 0.1, MaxGrams);
        if (incomingGrams is null && Get(incoming, keep) > 0 && Math.Abs(Gap()) > 1e-9)
            g[index] = Math.Clamp(g[index] + Gap() / (Get(incoming, keep) / 100), 1, MaxGrams);

        return g.Select(x => Math.Max(1, Math.Round(x, MidpointRounding.AwayFromZero))).ToList();

        double Gap() => Get(before, keep) - Get(Total(foods, g), keep);
    }
}
