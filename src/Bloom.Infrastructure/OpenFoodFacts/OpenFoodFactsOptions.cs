namespace Bloom.Infrastructure.OpenFoodFacts;

public sealed class OpenFoodFactsOptions
{
    public const string SectionName = "OpenFoodFacts";

    /// <summary>Off = no outside calls; search then returns the user's own foods with a note.</summary>
    public bool Enabled { get; set; } = true;

    public string BaseUrl { get; set; } = "https://world.openfoodfacts.org";

    /// <summary>Open Food Facts asks every client to name itself. Generic on purpose: no personal data.</summary>
    public string UserAgent { get; set; } = "Bloom/1.0 (self-hosted health tracker)";

    /// <summary>How long a search may take before the user gets their own foods only.</summary>
    public int TimeoutSeconds { get; set; } = 6;
}
