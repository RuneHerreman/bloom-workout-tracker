namespace Bloom.Application.Nutrition;

/// <summary>One eating occasion: what was eaten together, grams per food, and its time (minutes since local midnight).</summary>
public sealed record Basket(DateOnly Day, int Minute, IReadOnlyDictionary<Guid, decimal> Foods);

/// <summary>Foods you keep eating together, each with its usual (median) grams.</summary>
/// <param name="Days">On how many different days.</param>
/// <param name="Minute">The usual time of day.</param>
/// <param name="Times">Every time you had it.</param>
public sealed record FoodSet(IReadOnlyList<(Guid Food, decimal Grams)> Foods, int Days, int Minute, IReadOnlyList<(DateOnly Day, int Minute)> Times);

/// <summary><paramref name="Food"/> was there <paramref name="Times"/> of the <paramref name="Of"/> occasions with <paramref name="With"/>.</summary>
public sealed record FoodPair(Guid Food, Guid With, decimal Grams, int Times, int Of, double Score);

/// <summary>
/// Which foods go together (#180), pure maths like <see cref="EatingPattern"/>: eating occasions are the baskets,
/// pairs are association rules (support, confidence, lift), usual meals are closed frequent sets (Apriori).
/// </summary>
public static class FoodPairs
{
    public const int Days = 90;
    public const int MinSupport = 3;
    public const double MinConfidence = 0.3;
    public const double MinLift = 1.2;
    public const int MaxSetSize = 6;
    /// <summary>A smaller set is dropped when a larger one holding it comes this share of its days.</summary>
    public const double AlmostAlways = 0.8;
    // shortcut: keeps Apriori small for absurdly long sittings; raise it if a real meal has more foods.
    private const int MaxBasket = 15;

    /// <summary>The best <paramref name="count"/> foods (of <paramref name="candidates"/>) to add to <paramref name="plate"/>.</summary>
    public static IReadOnlyList<FoodPair> GoesWith(
        IReadOnlyList<Basket> baskets, IReadOnlySet<Guid> plate, IReadOnlySet<Guid> candidates, int count = 3)
    {
        var eaten = baskets.SelectMany(b => b.Foods.Keys).GroupBy(f => f).ToDictionary(g => g.Key, g => g.Count());
        var pairs = new List<FoodPair>();
        foreach (var with in plate)
        {
            var having = baskets.Where(b => b.Foods.ContainsKey(with)).ToList();
            foreach (var together in having.SelectMany(b => b.Foods).Where(f => !plate.Contains(f.Key) && candidates.Contains(f.Key)).GroupBy(f => f.Key))
            {
                var times = together.Count();
                var confidence = (double)times / having.Count;
                var lift = confidence / ((double)eaten[together.Key] / baskets.Count);
                if (times < MinSupport || confidence < MinConfidence || lift <= MinLift) continue;
                pairs.Add(new FoodPair(together.Key, with, Median(together.Select(f => f.Value)), times, having.Count, confidence * lift));
            }
        }
        return pairs.GroupBy(p => p.Food).Select(g => g.OrderByDescending(p => p.Score).ThenByDescending(p => p.Times).First())
            .OrderByDescending(p => p.Score).ThenByDescending(p => p.Times).ThenBy(p => p.Food).Take(count).ToList();
    }

    /// <summary>Sets of 2-6 foods eaten together on at least <see cref="MinSupport"/> days, most days first.</summary>
    public static IReadOnlyList<FoodSet> UsualSets(IReadOnlyList<Basket> baskets) =>
        ClosedSets(baskets.Select(b => (IReadOnlyCollection<Guid>)[.. b.Foods.Keys]).ToList(),
                ids => ids.Select(i => baskets[i].Day).Distinct().Count(), MinSupport, MaxSetSize)
            .Select(s => new FoodSet(
                s.Items.Select(f => (f, Median(s.Baskets.Select(i => baskets[i].Foods[f])))).ToList(),
                s.Support, TimeOfDay(s.Baskets.Select(i => baskets[i].Minute)), s.Baskets.Select(i => (baskets[i].Day, baskets[i].Minute)).ToList()))
            .ToList();

    /// <summary>
    /// Apriori over any baskets: the sets of 2 to <paramref name="maxSize"/> items with at least <paramref name="min"/>
    /// support, without those a larger set almost always comes with. Most supported first.
    /// </summary>
    /// <param name="support">What a set counts for, given the baskets holding it (days, or occasions).</param>
    public static IReadOnlyList<(T[] Items, List<int> Baskets, int Support)> ClosedSets<T>(
        IReadOnlyList<IReadOnlyCollection<T>> baskets, Func<List<int>, int> support, int min, int maxSize) where T : IComparable<T>
    {
        var having = new Dictionary<T, List<int>>();
        for (var i = 0; i < baskets.Count; i++)
            foreach (var item in baskets[i].Distinct().Order().Take(MaxBasket))
            {
                if (!having.TryGetValue(item, out var list)) having[item] = list = [];
                list.Add(i);
            }

        var singles = having.Where(f => support(f.Value) >= min).Select(f => f.Key).Order().ToList();
        var holds = singles.ToDictionary(f => f, f => having[f].ToHashSet());
        var level = singles.Select(f => (Items: new[] { f }, Baskets: having[f])).ToList();
        var frequent = new List<(T[] Items, List<int> Baskets, int Support)>();
        for (var size = 2; size <= maxSize && level.Count > 0; size++)
        {
            var next = new List<(T[] Items, List<int> Baskets)>();
            foreach (var (items, inBaskets) in level)
                foreach (var item in singles.Where(f => f.CompareTo(items[^1]) > 0))
                {
                    var both = inBaskets.Where(holds[item].Contains).ToList();
                    var count = support(both);
                    if (count < min) continue;
                    next.Add(([.. items, item], both));
                    frequent.Add(([.. items, item], both, count));
                }
            level = next;
        }

        return frequent
            .Where(s => !frequent.Any(t => t.Items.Length > s.Items.Length && t.Support >= AlmostAlways * s.Support && !s.Items.Except(t.Items).Any()))
            // Parts of one long meal (more than maxSize items) happen on exactly the same occasions: keep one of them.
            .DistinctBy(s => string.Join(',', s.Baskets))
            .OrderByDescending(s => s.Support).ThenByDescending(s => s.Items.Length)
            .ToList();
    }

    private static decimal Median(IEnumerable<decimal> values)
    {
        var sorted = values.Order().ToList();
        var mid = sorted.Count / 2;
        return sorted.Count % 2 == 1 ? sorted[mid] : Math.Round((sorted[mid - 1] + sorted[mid]) / 2, 1);
    }

    /// <summary>The circular mean, so 23:30 and 00:30 average to midnight.</summary>
    public static int TimeOfDay(IEnumerable<int> minutes)
    {
        var angles = minutes.Select(m => m * 2 * Math.PI / 1440).ToList();
        var mean = Math.Atan2(angles.Sum(Math.Sin), angles.Sum(Math.Cos)) * 1440 / (2 * Math.PI);
        return ((int)Math.Round(mean) + 1440) % 1440;
    }
}
