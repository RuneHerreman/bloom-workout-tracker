namespace Bloom.Infrastructure.Strava;

public class StravaOptions
{
    public const string SectionName = "Strava";

    public string ClientId { get; set; } = string.Empty;
    public string ClientSecret { get; set; } = string.Empty;
    public string RedirectUri { get; set; } = string.Empty;
    public string FrontendUrl { get; set; } = "http://localhost:3000";

    /// <summary>
    /// Subscribe to Strava push events (needs Webhooks:PublicBaseUrl and <see cref="WebhookVerifyToken"/>).
    /// Off by default: the on-load sync then stays the only way activities arrive.
    /// </summary>
    public bool WebhooksEnabled { get; set; }

    /// <summary>Shared secret Strava echoes back when validating the callback. Never commit a real value.</summary>
    public string WebhookVerifyToken { get; set; } = string.Empty;

    /// <summary>Events for the same activity arriving within this window are processed as one.</summary>
    public int WebhookCoalesceSeconds { get; set; } = 10;
}
