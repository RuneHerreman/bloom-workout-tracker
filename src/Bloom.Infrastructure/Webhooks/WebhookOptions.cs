namespace Bloom.Infrastructure.Webhooks;

/// <summary>
/// Where the outside world reaches this instance. Adapters build the callback URLs they register
/// with third-party providers from <see cref="PublicBaseUrl"/> (e.g. <c>https://bloom.example.ts.net:8443</c>).
/// Only required when some provider webhook is enabled; see "Public webhooks" in the README.
/// </summary>
public class WebhookOptions
{
    public const string SectionName = "Webhooks";
    public const string PathPrefix = "/webhooks";

    public string PublicBaseUrl { get; set; } = string.Empty;

    public string CallbackUrl(string providerPath) =>
        $"{PublicBaseUrl.TrimEnd('/')}{PathPrefix}/{providerPath.TrimStart('/')}";

    public static bool IsValid(WebhookOptions options) =>
        Uri.TryCreate(options.PublicBaseUrl, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.AbsolutePath == "/";
}
