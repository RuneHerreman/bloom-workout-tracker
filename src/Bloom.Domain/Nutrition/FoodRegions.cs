namespace Bloom.Domain.Nutrition;

/// <summary>
/// The countries a user can pick as their food region (#264): an Open Food Facts country tag, with the countries
/// whose products come next. Reference data, not an aggregate.
/// </summary>
public static class FoodRegions
{
    private static readonly Dictionary<string, string[]> Nearby = new()
    {
        ["en:belgium"] = ["en:netherlands", "en:france", "en:germany", "en:luxembourg"],
        ["en:netherlands"] = ["en:belgium", "en:germany", "en:france", "en:luxembourg"],
        ["en:luxembourg"] = ["en:belgium", "en:france", "en:germany", "en:netherlands"],
        ["en:france"] = ["en:belgium", "en:spain", "en:italy", "en:switzerland", "en:germany", "en:luxembourg"],
        ["en:germany"] = ["en:austria", "en:switzerland", "en:netherlands", "en:belgium", "en:denmark", "en:poland", "en:france"],
        ["en:austria"] = ["en:germany", "en:switzerland", "en:italy"],
        ["en:switzerland"] = ["en:germany", "en:france", "en:italy", "en:austria"],
        ["en:italy"] = ["en:france", "en:switzerland", "en:austria", "en:spain"],
        ["en:spain"] = ["en:portugal", "en:france", "en:italy"],
        ["en:portugal"] = ["en:spain", "en:france"],
        ["en:united-kingdom"] = ["en:ireland", "en:france", "en:belgium", "en:netherlands"],
        ["en:ireland"] = ["en:united-kingdom", "en:france", "en:netherlands"],
        ["en:denmark"] = ["en:sweden", "en:germany", "en:norway"],
        ["en:sweden"] = ["en:norway", "en:denmark", "en:finland"],
        ["en:norway"] = ["en:sweden", "en:denmark", "en:finland"],
        ["en:finland"] = ["en:sweden", "en:norway", "en:denmark"],
        ["en:poland"] = ["en:germany", "en:sweden"],
        ["en:united-states"] = ["en:canada"],
        ["en:canada"] = ["en:united-states"],
        ["en:australia"] = ["en:new-zealand"],
        ["en:new-zealand"] = ["en:australia"],
    };

    /// <summary>Every country that can be picked, as an Open Food Facts tag.</summary>
    public static IReadOnlyCollection<string> Countries => Nearby.Keys;

    public static bool IsKnown(string tag) => Nearby.ContainsKey(tag);

    /// <summary>The countries whose products come after the home country's; empty for a country that isn't listed.</summary>
    public static IReadOnlyList<string> NearbyTo(string tag) => Nearby.TryGetValue(tag, out var near) ? near : [];
}
