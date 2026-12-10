using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;

namespace Bloom.Application.Nutrition;

/// <summary>
/// How much of a total a nutrient's amount covers: the share of the calories that came from foods which know that
/// nutrient. A day of five foods where only the cereal lists vitamin B1 has a B1 total, but it's the cereal's B1, not
/// the day's; the breakdown greys such a value instead of presenting it as the whole story.
/// </summary>
public static class NutrientCoverage
{
    /// <summary>
    /// Per nutrient that any item knows (fibre and the other nutrients; energy and macros are always known), its share
    /// of the calories, 0–1. Items without calories (water, black coffee) count by number when nothing has calories.
    /// </summary>
    public static IReadOnlyDictionary<string, decimal> Of(IReadOnlyCollection<Nutrients> items)
    {
        if (items.Count == 0) return new Dictionary<string, decimal>();
        var totalKcal = items.Sum(i => i.Kcal);
        decimal Weight(Nutrients i) => totalKcal > 0 ? i.Kcal : 1;
        var total = totalKcal > 0 ? totalKcal : items.Count;

        var keys = items.SelectMany(i => i.Other.Keys).Distinct(StringComparer.Ordinal).ToList();
        if (items.Any(i => i.FibreG is not null)) keys.Add(NutrientCatalog.Fibre);
        return keys.ToDictionary(
            key => key,
            key => Math.Round(items.Where(i => i[key] is not null).Sum(Weight) / total, 2),
            StringComparer.Ordinal);
    }
}
