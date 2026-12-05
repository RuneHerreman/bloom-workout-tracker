namespace Bloom.Infrastructure.GoogleHealth;

public class GoogleHealthOptions
{
    public const string SectionName = "GoogleHealth";

    public string ClientId { get; set; } = string.Empty;
    public string ClientSecret { get; set; } = string.Empty;
    /// <summary>Must be registered on the OAuth client, e.g. <c>https://bloom.example/api/google-health/callback</c>.</summary>
    public string RedirectUri { get; set; } = string.Empty;
    public string FrontendUrl { get; set; } = "http://localhost:3000";

    /// <summary>Catch every connection up once a day; the safety net when webhooks are off or a notification is lost.</summary>
    public bool DailySyncEnabled { get; set; } = true;
    /// <summary>Hour of the day (UTC) the daily sync runs.</summary>
    public int DailySyncHourUtc { get; set; } = 4;

    /// <summary>
    /// Receive notifications for new data (needs Webhooks:PublicBaseUrl, <see cref="ProjectNumber"/>,
    /// <see cref="WebhookSecret"/> and <see cref="ServiceAccountKeyPath"/>). Off by default: the daily sync then does the work.
    /// </summary>
    public bool WebhooksEnabled { get; set; }
    /// <summary>The Google Cloud project <b>number</b> (not its id) the subscriber lives in.</summary>
    public string ProjectNumber { get; set; } = string.Empty;
    /// <summary>Our subscriber's id at Google: 4–36 characters, [a-z][a-z0-9-]*[a-z0-9].</summary>
    public string SubscriberId { get; set; } = "bloom";
    /// <summary>Google sends this back as the Authorization header (<c>Bearer …</c>) on every notification. Never commit a real value.</summary>
    public string WebhookSecret { get; set; } = string.Empty;
    /// <summary>A service account key (JSON) with access to the project, used to manage the subscriber and subscriptions.</summary>
    public string ServiceAccountKeyPath { get; set; } = string.Empty;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) && !ClientId.StartsWith("__", StringComparison.Ordinal);

    /// <summary>What Google puts in the Authorization header of a notification.</summary>
    public string WebhookAuthorization => $"Bearer {WebhookSecret}";
}
