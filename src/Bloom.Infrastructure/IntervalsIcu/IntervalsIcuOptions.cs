namespace Bloom.Infrastructure.IntervalsIcu;

public class IntervalsIcuOptions
{
    public const string SectionName = "IntervalsIcu";

    public string ClientId { get; set; } = string.Empty;
    public string ClientSecret { get; set; } = string.Empty;
    /// <summary>Must be registered on the app at intervals.icu, e.g. <c>https://bloom.example/api/intervals-icu/callback</c>.</summary>
    public string RedirectUri { get; set; } = string.Empty;
    public string FrontendUrl { get; set; } = "http://localhost:3000";

    /// <summary>
    /// People can connect with their own API key from intervals.icu, without an app there. Its terms allow a personal key
    /// for one's own data, and ask an app that serves several people to use OAuth: such an instance turns this off.
    /// </summary>
    public bool ApiKeysEnabled { get; set; } = true;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) && !ClientId.StartsWith("__", StringComparison.Ordinal);
}
