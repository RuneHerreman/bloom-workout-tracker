namespace Bloom.Infrastructure.OpenFoodFacts;

public sealed class OpenFoodFactsOptions
{
    public const string SectionName = "OpenFoodFacts";

    /// <summary>Off = no outside calls; search then returns the user's own foods with a note.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Product lookups by barcode.</summary>
    public string BaseUrl { get; set; } = "https://world.openfoodfacts.org";

    /// <summary>
    /// Text search (Search-a-licious). The older /cgi/search.pl on BaseUrl is limited to about 10 requests a minute
    /// and answers 503 beyond that, which search-as-you-type reaches quickly.
    /// </summary>
    public string SearchUrl { get; set; } = "https://search.openfoodfacts.org";

    /// <summary>
    /// The languages whose product names text search looks in. Without them only English names are searched, and a Dutch
    /// "Skyr Yoghurt Perzik" from Albert Heijn isn't found.
    /// </summary>
    public string SearchLanguages { get; set; } = "en,nl,fr,de";

    /// <summary>The country whose products come first in a search, as an Open Food Facts tag; empty for no preference.</summary>
    public string HomeCountry { get; set; } = "en:belgium";

    /// <summary>The countries whose products come next, separated by commas.</summary>
    public string NearbyCountries { get; set; } = "en:france,en:netherlands,en:germany,en:luxembourg";

    /// <summary>Open Food Facts asks every client to name itself. Generic on purpose: no personal data.</summary>
    public string UserAgent { get; set; } = "Bloom/1.0 (self-hosted health tracker)";

    /// <summary>How long a search may take before the user gets their own foods only.</summary>
    public int TimeoutSeconds { get; set; } = 6;
}
