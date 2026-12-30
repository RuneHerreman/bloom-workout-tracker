using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;

namespace Bloom.Infrastructure.OpenFoodFacts;

/// <summary>One product a search found, with what decides its place in the list.</summary>
/// <param name="Brands">All its brands; the candidate keeps only the first.</param>
/// <param name="Names">Its names in every language searched.</param>
/// <param name="Countries">Where it's sold, as tags ("en:belgium"); empty when nobody entered it.</param>
/// <param name="Scans">How many people scanned it: the records people use are the ones that get corrected.</param>
public sealed record OffHit(
    FoodCandidate Food, IReadOnlyList<string> Brands, IReadOnlyList<string> Names, IReadOnlyList<string> Countries, int Scans);

/// <summary>
/// Cleans up what Open Food Facts found: it has a record per barcode, so one product comes back many times with slightly
/// (or wildly) different calories, and it covers the whole world.
/// </summary>
public static class OffResults
{
    /// <summary>The best record of every product, best first, without those that miss their values or can't be right (<see cref="LabelCheck.Usable"/>).</summary>
    public static List<FoodCandidate> Best(string query, IReadOnlyList<OffHit> hits, IReadOnlyCollection<string> home)
    {
        var words = FoodIdentity.Words(query);
        return Distinct(hits.Where(h => LabelCheck.Usable(h.Food)).ToList(), home)
            .OrderBy(h => Fits(h, words) ? 0 : 1)       // a typo-tolerant match never comes before a real one
            .ThenBy(h => Elsewhere(h, home) ? 1 : 0)
            .ThenBy(h => Complete(h) ? 0 : 1)
            .Select(h => h.Food)                        // OrderBy is stable: otherwise as Open Food Facts ranked them
            .ToList();
    }

    /// <summary>One record per product, in the place of its first one.</summary>
    private static List<OffHit> Distinct(IReadOnlyList<OffHit> hits, IReadOnlyCollection<string> home)
    {
        var kept = new List<(OffHit Hit, FoodIdentity Identity, int Place)>();
        var byQuality = hits
            .Select((hit, place) => (Hit: hit, Identity: FoodIdentity.Of(hit.Food.Name, hit.Brands), Place: place))
            .OrderBy(x => Complete(x.Hit) ? 0 : 1)
            .ThenBy(x => x.Identity.Brands.Count > 0 ? 0 : 1)
            .ThenBy(x => x.Hit.Countries.Any(home.Contains) ? 0 : Elsewhere(x.Hit, home) ? 2 : 1)
            .ThenByDescending(x => x.Hit.Scans)
            .ThenBy(x => x.Place);
        foreach (var x in byQuality)
        {
            var same = kept.FindIndex(k => k.Identity.Covers(x.Identity));
            if (same < 0) kept.Add(x);
            else kept[same] = kept[same] with { Place = Math.Min(kept[same].Place, x.Place) };
        }
        return kept.OrderBy(k => k.Place).Select(k => k.Hit).ToList();
    }

    /// <summary>Whether every word typed is in one of its names or brands.</summary>
    private static bool Fits(OffHit hit, List<string> words)
    {
        var text = FoodIdentity.Words(string.Join(' ', hit.Names.Concat(hit.Brands)));
        return words.All(w => text.Any(t => t.Contains(w, StringComparison.Ordinal)));
    }

    private static bool Complete(OffHit hit) =>
        hit.Food.Per100G is { Kcal: <= 900, ProteinG: not null, CarbsG: not null, FatG: not null };

    /// <summary>Only sold outside Europe and the home countries (which can be the United States).</summary>
    private static bool Elsewhere(OffHit hit, IReadOnlyCollection<string> home) =>
        hit.Countries.Count > 0 && !hit.Countries.Any(c => Europe.Contains(c) || home.Contains(c));

    /// <summary>The EU and the countries around it, plus the tags for "everywhere".</summary>
    private static readonly HashSet<string> Europe = new[]
    {
        "austria", "belgium", "bulgaria", "croatia", "cyprus", "czech-republic", "denmark", "estonia", "finland", "france",
        "germany", "greece", "hungary", "ireland", "italy", "latvia", "lithuania", "luxembourg", "malta", "netherlands",
        "poland", "portugal", "romania", "slovakia", "slovenia", "spain", "sweden",
        "united-kingdom", "switzerland", "norway", "iceland", "liechtenstein", "european-union", "world",
    }.Select(c => $"en:{c}").ToHashSet(StringComparer.Ordinal);
}
